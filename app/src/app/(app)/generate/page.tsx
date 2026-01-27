'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { IMAGE_MODELS, MODEL_ORDER, ASPECT_RATIOS, isAspectCompatible, getMaxRefImages, getModelCredits, calculateCredits, CREDITS_PER_DOLLAR } from '@/lib/models'
import { createClient } from '@/lib/supabase/client'
import { debounce } from 'lodash'
import CollectionsManager from '@/components/CollectionsManager'

interface GeneratedImage {
  id: string
  modelKey: string
  modelName: string
  prompt: string
  aspectRatio: string
  imageUrl: string
  thumbnailUrl?: string | null
  storagePath?: string | null
  thumbnailPath?: string | null
  refImageUrls?: string[]
  refImagePaths?: string[]
  isFavorite?: boolean
  params?: Record<string, unknown>
  status: 'generating' | 'completed' | 'failed'
  error?: string
  pollUrl?: string | null
  predictionId?: string | null
  cost?: number // Calculated cost at generation time
  metrics?: {
    predict_time?: number
    input_token_count?: number
    output_token_count?: number
  } | null
  // Debug: full Replicate response for cost analysis
  replicateResponse?: Record<string, unknown> | null
}

interface ReferenceImage {
  id: string
  file: File
  dataUrl: string
}

export default function GeneratePage() {
  const supabase = createClient()
  
  // State for user profile and preferences
  const [profile, setProfile] = useState<any>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [isInitialized, setIsInitialized] = useState(false)

  // Generation state
  const [prompt, setPrompt] = useState('')
  const [selectedModels, setSelectedModels] = useState<Set<string>>(new Set(['flux-2-pro']))
  const [selectedAspect, setSelectedAspect] = useState('16:9')
  const [batchSize, setBatchSize] = useState(1)
  const [modelParams, setModelParams] = useState<Record<string, Record<string, unknown>>>({})
  const [referenceImages, setReferenceImages] = useState<ReferenceImage[]>([])
  const [expandedModel, setExpandedModel] = useState<string | null>(null)
  const [settingsPopoverPos, setSettingsPopoverPos] = useState<{ top: number; left: number } | null>(null)
  const [mobilePickerOpen, setMobilePickerOpen] = useState(false)
  
  // Gallery state
  const [generatedImages, setGeneratedImages] = useState<GeneratedImage[]>([])
  const [isGenerating, setIsGenerating] = useState(false)
  const [activeGenerations, setActiveGenerations] = useState(0)
  
  // UI state
  const [lightboxImage, setLightboxImage] = useState<GeneratedImage | null>(null)
  const [debugImage, setDebugImage] = useState<GeneratedImage | null>(null)
  const [favorites, setFavorites] = useState<Set<string>>(new Set())
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false)
  const [itemsInCollections, setItemsInCollections] = useState<Set<string>>(new Set())
  const [collectionsLoaded, setCollectionsLoaded] = useState(false)
  const [openCollectionId, setOpenCollectionId] = useState<string | null>(null)
  const [openCollectionName, setOpenCollectionName] = useState<string>('')
  const [collectionItems, setCollectionItems] = useState<GeneratedImage[]>([])
  const [isLoadingCollection, setIsLoadingCollection] = useState(false)
  const [isDraggingOver, setIsDraggingOver] = useState(false)
  const [refWarning, setRefWarning] = useState<string | null>(null)
  const [aspectWarning, setAspectWarning] = useState<string | null>(null)
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [gridColumns, setGridColumns] = useState(4)
  const [hasMoreGenerations, setHasMoreGenerations] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pollingIdsRef = useRef<Set<string>>(new Set())
  const isLoadingMoreRef = useRef(false)
  const generationPageRef = useRef(0)
  const showFavoritesOnlyRef = useRef(showFavoritesOnly)
  
  // Queue system for rate limiting API calls
  const generationQueueRef = useRef<GeneratedImage[]>([])
  const activeGenerationsRef = useRef(0)
  const isProcessingQueueRef = useRef(false)
  const referenceImagesRef = useRef<ReferenceImage[]>([])

  const GENERATIONS_PAGE_SIZE = 24
  const THUMBNAIL_SIZE = 500
  const THUMBNAIL_QUALITY = 0.85
  const MAX_CONCURRENT_API_CALLS = 2  // Max simultaneous API calls to Replicate
  const API_CALL_DELAY_MS = 1000      // Delay between starting new API calls

  const mapGeneration = (g: any): GeneratedImage => ({
    id: g.id,
    modelKey: g.model_key,
    modelName: g.model_name,
    prompt: g.prompt,
    aspectRatio: g.aspect_ratio,
    imageUrl: g.image_url || '',
    thumbnailUrl: g.thumbnail_url || null,
    storagePath: g.storage_path,
    thumbnailPath: g.thumbnail_path || null,
    refImageUrls: g.metadata?.ref_image_urls || [],
    refImagePaths: g.metadata?.ref_image_paths || [],
    params: g.metadata?.params || {},
    isFavorite: g.is_favorite,
    status: (g.status || 'completed') as GeneratedImage['status'],
    error: g.error || undefined,
    pollUrl: g.poll_url || null,
    predictionId: g.prediction_id || null,
    cost: g.cost || undefined,
    metrics: g.metadata?.metrics || null,
  })

  // 1. Fetch profile and preferences on mount
  useEffect(() => {
    async function loadProfile() {
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        setUserId(user.id)
        const { data: profileData } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .single()
        
        if (profileData) {
          setProfile(profileData)
          const prefs = profileData.preferences || {}
          
          // Apply saved preferences
          if (prefs.selectedModels) setSelectedModels(new Set(prefs.selectedModels))
          if (prefs.selectedAspect) setSelectedAspect(prefs.selectedAspect)
          if (prefs.batchSize) setBatchSize(prefs.batchSize)
          if (prefs.modelParams) setModelParams(prefs.modelParams)
          if (prefs.gridColumns) setGridColumns(prefs.gridColumns)
        }

      }
      setIsInitialized(true)
    }
    loadProfile()
  }, [])

  const resumePendingGenerations = (items: GeneratedImage[]) => {
    // Items with pollUrl: resume polling
    const withPollUrl = items.filter((g) => g.status === 'generating' && g.pollUrl)
    // Items without pollUrl: need to be re-queued
    const withoutPollUrl = items.filter((g) => g.status === 'generating' && !g.pollUrl)
    
    if (withPollUrl.length === 0 && withoutPollUrl.length === 0) return
    
    setIsGenerating(true)
    
    // Resume polling for items that have poll URLs
    withPollUrl.forEach((generation) => {
      setActiveGenerations((prev) => prev + 1)
      startPolling(generation, generation.pollUrl!, generation.predictionId).finally(() => {
        setActiveGenerations((prev) => {
          const next = Math.max(0, prev - 1)
          if (next === 0 && generationQueueRef.current.length === 0) setIsGenerating(false)
          return next
        })
      })
    })
    
    // Re-queue items that don't have poll URLs yet
    if (withoutPollUrl.length > 0) {
      console.log(`[Resume] Re-queuing ${withoutPollUrl.length} items without poll URLs`)
      const queueItems = withoutPollUrl.map(p => ({ ...p, refImages: [] as ReferenceImage[] }))
      generationQueueRef.current.push(...queueItems)
      processQueue()
    }
  }

  // Keep refs in sync with state
  useEffect(() => {
    showFavoritesOnlyRef.current = showFavoritesOnly
  }, [showFavoritesOnly])
  
  useEffect(() => {
    referenceImagesRef.current = referenceImages
  }, [referenceImages])

  const fetchGenerations = useCallback(
    async ({ reset = false }: { reset?: boolean } = {}) => {
      if (!userId || isLoadingMoreRef.current) return
      isLoadingMoreRef.current = true
      setIsLoadingMore(true)

      const page = reset ? 0 : generationPageRef.current
      const favoritesOnly = showFavoritesOnlyRef.current
      
      let query = supabase
        .from('generations')
        .select('*')
        .order('created_at', { ascending: false })
        .range(page * GENERATIONS_PAGE_SIZE, page * GENERATIONS_PAGE_SIZE + GENERATIONS_PAGE_SIZE - 1)

      if (favoritesOnly) {
        query = query.eq('is_favorite', true)
      }

      const { data } = await query
      if (data) {
        const mapped = data.map(mapGeneration)
        setGeneratedImages((prev) => {
          const merged = reset
            ? mapped
            : [...prev, ...mapped.filter((item: GeneratedImage) => !prev.some((p) => p.id === item.id))]
          setFavorites(new Set(merged.filter((g: GeneratedImage) => g.isFavorite).map((g: GeneratedImage) => g.id)))
          return merged
        })

        if (reset) {
          resumePendingGenerations(mapped)
        }

        generationPageRef.current = page + 1
        setHasMoreGenerations(mapped.length === GENERATIONS_PAGE_SIZE)
      } else if (reset) {
        setGeneratedImages([])
        setFavorites(new Set())
        setHasMoreGenerations(false)
      }
      isLoadingMoreRef.current = false
      setIsLoadingMore(false)
    },
    [userId]
  )

  useEffect(() => {
    if (!userId || openCollectionId) return
    generationPageRef.current = 0
    setHasMoreGenerations(true)
    isLoadingMoreRef.current = false
    // Update the ref before fetching so the callback has the latest value
    showFavoritesOnlyRef.current = showFavoritesOnly
    fetchGenerations({ reset: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, showFavoritesOnly, openCollectionId])

  useEffect(() => {
    if (openCollectionId) return
    const handleScroll = () => {
      if (!hasMoreGenerations || isLoadingMoreRef.current) return
      if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 600) {
        fetchGenerations()
      }
    }
    window.addEventListener('scroll', handleScroll)
    return () => window.removeEventListener('scroll', handleScroll)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasMoreGenerations, openCollectionId])

  // Load collection items when a collection is opened
  useEffect(() => {
    if (!openCollectionId) {
      setCollectionItems([])
      return
    }

    const loadCollection = async () => {
      setIsLoadingCollection(true)
      try {
        const res = await fetch(`/api/collections/${openCollectionId}`)
        const data = await res.json()
        if (data.collection) {
          const itemIds = data.collection.collection_items
            .filter((item: any) => item.generation_type === 'image')
            .map((item: any) => item.generation_id)
          if (itemIds.length === 0) {
            setCollectionItems([])
            setIsLoadingCollection(false)
            return
          }
          const { data: items } = await supabase
            .from('generations')
            .select('*')
            .in('id', itemIds)
          if (items) {
            const mapped = items.map(mapGeneration)
            const byId = new Map(mapped.map((item: GeneratedImage) => [item.id, item]))
            const ordered = itemIds.map((id: string) => byId.get(id)).filter(Boolean) as GeneratedImage[]
            setCollectionItems(ordered)
          }
        }
      } catch (error) {
        console.error('Failed to load collection:', error)
      }
      setIsLoadingCollection(false)
    }
    loadCollection()
  }, [openCollectionId])

  // 2. Debounced save preferences to Supabase
  const savePreferences = useCallback(
    debounce(async (newPrefs: any) => {
      if (!userId) return
      
      // Fetch current preferences to merge
      const { data: currentProfile } = await supabase
        .from('profiles')
        .select('preferences')
        .eq('id', userId)
        .single()
      
      const merged = {
        ...(currentProfile?.preferences || {}),
        ...newPrefs
      }
      
      await supabase
        .from('profiles')
        .update({ preferences: merged })
        .eq('id', userId)
    }, 500), // Reduced from 2000ms to 500ms
    [userId]
  )

  // Watch for changes and save (only after initialization)
  useEffect(() => {
    if (!isInitialized || !userId) return
    
    const currentPrefs = {
      selectedModels: Array.from(selectedModels),
      selectedAspect,
      batchSize,
      modelParams,
      gridColumns
    }
    savePreferences(currentPrefs)
  }, [selectedModels, selectedAspect, batchSize, modelParams, gridColumns, isInitialized, userId, savePreferences])

  // Calculate credits and limits
  const totalCredits = calculateCredits(Array.from(selectedModels), batchSize, modelParams)
  const maxRefImages = getMaxRefImages(Array.from(selectedModels))
  const refImagesExceedLimit = maxRefImages > 0 && referenceImages.length > maxRefImages
  const iconButtonSize = gridColumns >= 4 ? 34 : gridColumns === 3 ? 38 : 42
  const iconSvgSize = gridColumns >= 4 ? 16 : gridColumns === 3 ? 18 : 20
  const overlayPadding = gridColumns >= 4 ? 12 : 16

  const getFirstCompatibleAspect = (models: Set<string>) => {
    const modelKeys = Array.from(models)
    if (modelKeys.length === 0) return selectedAspect
    const allRatios = Object.keys(ASPECT_RATIOS)
    const compatible = allRatios.find((ratio) =>
      modelKeys.every((key) => IMAGE_MODELS[key]?.aspectRatios.includes(ratio))
    )
    if (compatible) return compatible
    const fallback = IMAGE_MODELS[modelKeys[0]]?.aspectRatios[0]
    return fallback || selectedAspect
  }

  const isAspectAllowed = (ratio: string, models: Set<string>) => {
    if (models.size === 0) return true
    return Array.from(models).every((key) => IMAGE_MODELS[key]?.aspectRatios.includes(ratio))
  }

  // Toggle model selection
  const toggleModel = (modelKey: string) => {
    const newSelected = new Set(selectedModels)
    if (newSelected.has(modelKey)) {
      // Allow unselecting even the last model
      newSelected.delete(modelKey)
    } else {
      newSelected.add(modelKey)
    }
    
    // Skip aspect ratio check if no models selected
    if (newSelected.size === 0) {
      setSelectedModels(newSelected)
      return
    }

    const compatibleAspect = getFirstCompatibleAspect(newSelected)
    if (selectedAspect !== compatibleAspect) {
      setSelectedAspect(compatibleAspect)
      const model = IMAGE_MODELS[modelKey]
      setAspectWarning(`${model.name} doesn't support ${selectedAspect}. Switched to ${compatibleAspect}.`)
      setTimeout(() => setAspectWarning(null), 3000)
    }
    setSelectedModels(newSelected)
    
    // Check if ref images exceed new limit
    const newMaxRef = getMaxRefImages(Array.from(newSelected))
    if (newMaxRef > 0 && referenceImages.length > newMaxRef) {
      setRefWarning(`${IMAGE_MODELS[modelKey].name} only supports ${newMaxRef} reference images. Extra images will be ignored.`)
      setTimeout(() => setRefWarning(null), 4000)
    }
  }

  const openSettings = (modelKey: string, button: HTMLButtonElement) => {
    const rect = button.getBoundingClientRect()
    const popoverWidth = 260
    const padding = 16
    let left = rect.left
    if (left + popoverWidth > window.innerWidth - padding) {
      left = window.innerWidth - padding - popoverWidth
    }
    const maxHeight = window.innerHeight * 0.7
    const top = Math.min(rect.bottom + 8, window.innerHeight - padding - maxHeight)
    setExpandedModel(modelKey)
    setSettingsPopoverPos({ top, left })
  }

  // Handle reference image upload
  const addReferenceImage = async (dataUrl: string, file?: File) => {
    const resizedDataUrl = await resizeImageForReference(dataUrl, 1024)
    const newFile = file || new File([await (await fetch(dataUrl)).blob()], `ref-${Date.now()}.png`, { type: 'image/png' })
    
    setReferenceImages(prev => {
      const newRefs = [...prev, { id: crypto.randomUUID(), file: newFile, dataUrl: resizedDataUrl }]
      
      // Show warning if exceeding limit
      if (maxRefImages > 0 && newRefs.length > maxRefImages) {
        setRefWarning(`You have ${newRefs.length} images but selected models only support ${maxRefImages}. Extra images will be ignored.`)
        setTimeout(() => setRefWarning(null), 4000)
      }
      
      return newRefs
    })
  }

  const addReferenceImageFromUrl = async (url: string) => {
    // Use proxy to avoid CORS issues with B2/external URLs
    const proxyUrl = `/api/proxy-image?url=${encodeURIComponent(url)}`
    const response = await fetch(proxyUrl)
    if (!response.ok) throw new Error('Failed to download image')
    const blob = await response.blob()
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
    await addReferenceImage(dataUrl, new File([blob], `ref-${Date.now()}.png`, { type: blob.type || 'image/png' }))
  }

  const handleRefImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files) return

    for (const file of Array.from(files)) {
      const dataUrl = await readFileAsDataUrl(file)
      await addReferenceImage(dataUrl, file)
    }
    
    e.target.value = ''
  }

  const removeRefImage = (id: string) => {
    setReferenceImages(prev => prev.filter(img => img.id !== id))
  }

  const readFileAsDataUrl = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = reject
      reader.readAsDataURL(file)
    })
  }

  // Resize for reference images - max dimension with full quality, no file size limit
  const resizeImageForReference = (dataUrl: string, maxDim: number): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        let { width, height } = img
        
        const originalSize = Math.round(dataUrl.length / 1024)
        console.log(`[RefImage] Original: ${img.width}x${img.height}, ~${originalSize}KB`)
        
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = (height / width) * maxDim
            width = maxDim
          } else {
            width = (width / height) * maxDim
            height = maxDim
          }
        }
        
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(img, 0, 0, width, height)
        
        // 95% quality JPEG - high quality with reasonable size
        const result = canvas.toDataURL('image/jpeg', 0.95)
        const newSize = Math.round(result.length / 1024)
        console.log(`[RefImage] Resized: ${Math.round(width)}x${Math.round(height)}, ~${newSize}KB (${Math.round((1 - newSize/originalSize) * 100)}% reduction)`)
        
        resolve(result)
      }
      img.src = dataUrl
    })
  }

  const uploadToB2 = async (image: GeneratedImage, imageUrl: string) => {
    if (!userId) throw new Error('User not found')

    const res = await fetch('/api/b2/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageUrl,
        userId,
        generationId: image.id,
        modelKey: image.modelKey,
      }),
    })

    const data = await res.json()
    if (!res.ok || data.error || !data.publicUrl) {
      throw new Error(data.error || 'Backblaze upload failed')
    }

    return { publicUrl: data.publicUrl as string, storageKey: data.key as string }
  }

  const createThumbnailDataUrl = async (sourceUrl: string) => {
    const proxyUrl = `/api/proxy-image?url=${encodeURIComponent(sourceUrl)}`
    const response = await fetch(proxyUrl)
    if (!response.ok) {
      throw new Error('Failed to fetch image for thumbnail')
    }
    const blob = await response.blob()

    const bitmap = await createImageBitmap(blob)
    const scale = Math.min(1, THUMBNAIL_SIZE / Math.max(bitmap.width, bitmap.height))
    const targetWidth = Math.max(1, Math.round(bitmap.width * scale))
    const targetHeight = Math.max(1, Math.round(bitmap.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetWidth
    canvas.height = targetHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Failed to create thumbnail context')

    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight)
    return canvas.toDataURL('image/jpeg', THUMBNAIL_QUALITY)
  }

  const uploadThumbnail = async (generationId: string, thumbnailDataUrl: string) => {
    if (!userId) throw new Error('User not found')
    const res = await fetch('/api/b2/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileData: thumbnailDataUrl,
        contentType: 'image/jpeg',
        filename: `${generationId}.jpg`,
        userId,
        generationId,
        keyPrefix: 'thumbnails',
      }),
    })
    const data = await res.json()
    if (!res.ok || data.error || !data.publicUrl) {
      throw new Error(data.error || 'Thumbnail upload failed')
    }
    return { publicUrl: data.publicUrl as string, storageKey: data.key as string }
  }

  const uploadReferenceImages = async (generationId: string, refImages?: ReferenceImage[]) => {
    const imagesToUpload = refImages || referenceImages
    if (!userId || imagesToUpload.length === 0) return []
    const uploads = imagesToUpload.map(async (ref, idx) => {
      const res = await fetch('/api/b2/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileData: ref.dataUrl,
          contentType: ref.file?.type || 'image/png',
          filename: `ref-${idx + 1}.png`,
          userId,
          generationId,
          keyPrefix: 'references'
        }),
      })
      const data = await res.json()
      if (!res.ok || data.error || !data.publicUrl) {
        throw new Error(data.error || 'Reference upload failed')
      }
      return { url: data.publicUrl as string, key: data.key as string }
    })
    return Promise.all(uploads)
  }

  const upsertGeneration = async (
    image: GeneratedImage,
    {
      imageUrl,
      storageKey,
      status,
      error,
      pollUrl,
      predictionId,
      refImageUrls,
      refImagePaths,
      thumbnailUrl,
      thumbnailPath,
      metrics,
    }: {
      imageUrl?: string
      storageKey?: string | null
      status?: GeneratedImage['status']
      error?: string | null
      pollUrl?: string | null
      predictionId?: string | null
      refImageUrls?: string[]
      refImagePaths?: string[]
      thumbnailUrl?: string | null
      thumbnailPath?: string | null
      metrics?: GeneratedImage['metrics']
    } = {}
  ) => {
    if (!userId) return
    const model = IMAGE_MODELS[image.modelKey]
    const params = image.params ?? modelParams[image.modelKey] ?? {}
    const finalRefUrls = refImageUrls ?? image.refImageUrls ?? []
    const finalRefPaths = refImagePaths ?? image.refImagePaths ?? []
    const finalImageUrl = imageUrl ?? image.imageUrl ?? ''
    const finalThumbnailUrl = thumbnailUrl ?? image.thumbnailUrl ?? null
    const finalThumbnailPath = thumbnailPath ?? image.thumbnailPath ?? null

    const metadata = {
      params,
      refImages: finalRefUrls.length,
      batchSize,
      ref_image_urls: finalRefUrls,
      ref_image_paths: finalRefPaths,
      metrics: metrics ?? image.metrics ?? null,
    }

    // Calculate credits based on params for variable-price models (store as dollars for DB compatibility)
    const calculatedCost = image.cost ?? (getModelCredits(image.modelKey, params) / CREDITS_PER_DOLLAR)

    const { error: upsertError } = await supabase.from('generations').upsert(
      {
        id: image.id,
        user_id: userId,
        model_key: image.modelKey,
        model_name: image.modelName,
        prompt: image.prompt,
        aspect_ratio: image.aspectRatio,
        image_url: finalImageUrl || null,
        storage_path: storageKey ?? image.storagePath ?? null,
        thumbnail_url: finalThumbnailUrl,
        thumbnail_path: finalThumbnailPath,
        cost: calculatedCost,
        metadata,
        status: status ?? image.status ?? 'completed',
        error: error ?? image.error ?? null,
        poll_url: pollUrl ?? image.pollUrl ?? null,
        prediction_id: predictionId ?? image.predictionId ?? null,
      },
      { onConflict: 'id' }
    )

    if (upsertError) {
      console.error('Save generation error:', upsertError)
    }
  }

  const startPolling = async (image: GeneratedImage, pollUrl: string, predictionId?: string | null) => {
    if (pollingIdsRef.current.has(image.id)) {
      console.log(`[Poll] Already polling ${image.id}, skipping`)
      return
    }
    pollingIdsRef.current.add(image.id)
    console.log(`[Poll] Started polling ${image.id}`)

    const startTime = Date.now()
    const MAX_POLL_TIME_MS = 10 * 60 * 1000  // 10 minutes max
    const FAST_POLL_INTERVAL = 5000          // 5 seconds for first minute
    const SLOW_POLL_INTERVAL = 30000         // 30 seconds after first minute
    const FAST_POLL_DURATION = 60000         // First minute uses fast polling

    try {
      while (true) {
        const elapsed = Date.now() - startTime
        
        // Determine poll interval based on elapsed time
        const pollInterval = elapsed < FAST_POLL_DURATION ? FAST_POLL_INTERVAL : SLOW_POLL_INTERVAL
        await new Promise((r) => setTimeout(r, pollInterval))

        let pollRes: Response
        let result: Record<string, unknown>
        
        try {
          pollRes = await fetch('/api/replicate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'poll',
              pollUrl,
            }),
          })
          result = await pollRes.json()
        } catch (fetchError) {
          console.error(`[Poll] Fetch error for ${image.id}:`, fetchError)
          continue  // Retry on network errors
        }

        if (!pollRes.ok) {
          console.error(`[Poll] HTTP error for ${image.id}: ${pollRes.status}`, result)
          continue
        }

        const elapsedSec = Math.round(elapsed / 1000)
        console.log(`[Poll] ${image.id} status: ${result.status}, elapsed: ${elapsedSec}s`)

        if (result.status === 'succeeded' && result.output) {
          const output = result.output as string | string[]
          const imageUrl = Array.isArray(output) ? output[0] : output
          const uploaded = await uploadToB2(image, imageUrl)
          let thumbnailUpload: { publicUrl: string; storageKey: string } | null = null
          try {
            const thumbnailDataUrl = await createThumbnailDataUrl(uploaded.publicUrl)
            thumbnailUpload = await uploadThumbnail(image.id, thumbnailDataUrl)
          } catch (thumbError) {
            console.error('Thumbnail upload failed:', thumbError)
          }

          // Capture metrics and full response from Replicate
          const metrics = result.metrics || null
          // Store relevant parts of the response for debugging (exclude large output data)
          const replicateResponse = {
            id: result.id,
            status: result.status,
            model: result.model,
            version: result.version,
            created_at: result.created_at,
            completed_at: result.completed_at,
            metrics: result.metrics,
            // Check for any cost/billing fields
            cost: result.cost,
            billing: result.billing,
            price: result.price,
            credits: result.credits,
            hardware: result.hardware,
          }
          console.log(`[Poll] ${image.id} Replicate response:`, replicateResponse)

          setGeneratedImages((prev) =>
            prev.map((img) =>
              img.id === image.id
                ? {
                    ...img,
                    imageUrl: uploaded.publicUrl,
                    storagePath: uploaded.storageKey,
                    thumbnailUrl: thumbnailUpload?.publicUrl ?? img.thumbnailUrl ?? null,
                    thumbnailPath: thumbnailUpload?.storageKey ?? img.thumbnailPath ?? null,
                    status: 'completed' as const,
                    metrics,
                    replicateResponse,
                  }
                : img
            )
          )

          await upsertGeneration(image, {
            imageUrl: uploaded.publicUrl,
            storageKey: uploaded.storageKey,
            thumbnailUrl: thumbnailUpload?.publicUrl ?? null,
            thumbnailPath: thumbnailUpload?.storageKey ?? null,
            status: 'completed',
            metrics,
          })
          return
        } else if (result.status === 'failed' || result.status === 'canceled') {
          throw new Error((result.error as string) || 'Generation failed')
        } else if (result.status === 'starting' || result.status === 'processing') {
          // Job is still active - continue polling unless we've hit the max time
          const elapsed = Date.now() - startTime
          if (elapsed >= MAX_POLL_TIME_MS) {
            throw new Error(`Generation timed out after 10 minutes (status: ${result.status})`)
          }
          // Continue polling - job is still in progress
        } else {
          // Unknown status - keep polling but log it
          console.warn(`[Poll] ${image.id} unknown status: ${result.status}`)
        }
      }
      
      // This line should never be reached due to the while(true) loop
      throw new Error('Generation timed out')
    } catch (err) {
      const message = (err as Error).message
      console.error('Generation error:', err)
      setGeneratedImages((prev) =>
        prev.map((img) => (img.id === image.id ? { ...img, status: 'failed' as const, error: message } : img))
      )
      await upsertGeneration(image, {
        status: 'failed',
        error: message,
        pollUrl,
        predictionId,
      })
    } finally {
      pollingIdsRef.current.delete(image.id)
    }
  }

  // Process a single generation from the queue
  const processQueueItem = async (item: GeneratedImage & { refImages?: ReferenceImage[] }) => {
    const refImages = item.refImages || []
    let refUrls: string[] = []
    let refPaths: string[] = []
    
    try {
      const model = IMAGE_MODELS[item.modelKey]
      const params = item.params || {}
      const payload = model.buildPayload(item.prompt, item.aspectRatio, params)
      
      console.log(`[Generate] Model: ${model.name}, Params:`, params, 'Payload:', payload)
      
      // Upload reference images to Replicate Files API first, then use URLs in payload
      // This avoids 413 Content Too Large errors from sending base64 in the request body
      if (refImages.length > 0 && model.refImages) {
        const imagesToUpload = refImages.slice(0, model.refImages.max)
        const replicateUrls: string[] = []
        
        console.log(`[Queue] Uploading ${imagesToUpload.length} reference images to Replicate Files API`)
        
        for (const ref of imagesToUpload) {
          try {
            const uploadRes = await fetch('/api/replicate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'upload',
                fileData: ref.dataUrl,
                filename: `ref-${Date.now()}.jpg`,
                contentType: 'image/jpeg'
              })
            })
            
            if (!uploadRes.ok) {
              const err = await uploadRes.json()
              console.error('[Queue] Failed to upload ref image:', err)
              throw new Error(err.error || 'Failed to upload reference image')
            }
            
            const uploadData = await uploadRes.json()
            console.log(`[Queue] Uploaded ref image: ${uploadData.publicUrl}`)
            replicateUrls.push(uploadData.publicUrl)
          } catch (err) {
            console.error('[Queue] Ref image upload error:', err)
            throw err
          }
        }
        
        // Add Replicate URLs to payload (not base64)
        if (model.refImages.format === 'single') {
          (payload as Record<string, unknown>)[model.refImages.param] = replicateUrls[0]
        } else {
          (payload as Record<string, unknown>)[model.refImages.param] = replicateUrls
        }
      }

      // Upload reference images to B2 for storage (separate from Replicate upload)
      if (refImages.length > 0) {
        const refUploads = await uploadReferenceImages(item.id, refImages)
        refUrls = refUploads.map((r) => r.url)
        refPaths = refUploads.map((r) => r.key)
      }
      
      console.log(`[Queue] Sending to Replicate: ${model.id}`)
      
      const createRes = await fetch('/api/replicate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          model: model.id,
          input: payload
        })
      })
      
      const prediction = await createRes.json()
      
      console.log(`[Queue] Replicate response:`, { status: createRes.status, ok: createRes.ok, error: prediction.error, id: prediction.id })
      
      if (!createRes.ok || prediction.error) {
        throw new Error(prediction.error || prediction.detail || `API error: ${createRes.status}`)
      }
      
      const pollUrl = prediction.urls?.get
      if (!pollUrl) {
        console.error('[Queue] No poll URL in response:', prediction)
        throw new Error('No poll URL returned')
      }
      
      console.log(`[Queue] Starting poll for ${item.id}, pollUrl: ${pollUrl}`)

      const trackedImage: GeneratedImage = {
        ...item,
        refImageUrls: refUrls,
        refImagePaths: refPaths,
        pollUrl,
        predictionId: prediction.id,
      }

      setGeneratedImages((prev) =>
        prev.map((img) =>
          img.id === item.id
            ? { ...img, refImageUrls: refUrls, refImagePaths: refPaths, pollUrl, predictionId: prediction.id }
            : img
        )
      )

      await upsertGeneration(trackedImage, {
        status: 'generating',
        pollUrl,
        predictionId: prediction.id,
        refImageUrls: refUrls,
        refImagePaths: refPaths,
      })

      // Start polling (this runs in background)
      startPolling(trackedImage, pollUrl, prediction.id)
      
    } catch (error) {
      console.error('Generation error:', error)
      setGeneratedImages(prev => prev.map(img => 
        img.id === item.id 
          ? { ...img, status: 'failed' as const, error: (error as Error).message }
          : img
      ))
      await upsertGeneration(
        { ...item, refImageUrls: refUrls, refImagePaths: refPaths },
        {
          status: 'failed',
          error: (error as Error).message,
          refImageUrls: refUrls,
          refImagePaths: refPaths,
        }
      )
    } finally {
      activeGenerationsRef.current = Math.max(0, activeGenerationsRef.current - 1)
      setActiveGenerations(activeGenerationsRef.current)
    }
  }

  // Queue processor - runs continuously when there are items
  const processQueue = async () => {
    if (isProcessingQueueRef.current) return
    isProcessingQueueRef.current = true
    
    console.log(`[Queue] Starting processor, ${generationQueueRef.current.length} items in queue`)
    
    while (generationQueueRef.current.length > 0) {
      // Wait if we're at max concurrent
      while (activeGenerationsRef.current >= MAX_CONCURRENT_API_CALLS) {
        await new Promise(r => setTimeout(r, 200))
      }
      
      // Get next item from queue
      const nextItem = generationQueueRef.current.shift()
      if (!nextItem) break
      
      // Increment active count
      activeGenerationsRef.current++
      setActiveGenerations(activeGenerationsRef.current)
      
      console.log(`[Queue] Processing item, ${generationQueueRef.current.length} remaining, ${activeGenerationsRef.current} active`)
      
      // Process in background (don't await)
      processQueueItem(nextItem)
      
      // Delay before starting next to avoid rate limits
      if (generationQueueRef.current.length > 0) {
        await new Promise(r => setTimeout(r, API_CALL_DELAY_MS))
      }
    }
    
    isProcessingQueueRef.current = false
    console.log('[Queue] Processor finished')
    
    // Check if we should stop the generating state
    if (activeGenerationsRef.current === 0) {
      setIsGenerating(false)
    }
  }

  // Generate images - adds to queue and starts processor
  const generateImages = async () => {
    if (!prompt.trim() || selectedModels.size === 0) return
    
    setIsGenerating(true)
    const modelsToGenerate = Array.from(selectedModels)
    
    // Capture current reference images for this batch
    const currentRefImages = [...referenceImagesRef.current]
    
    const placeholders: GeneratedImage[] = []
    for (const modelKey of modelsToGenerate) {
      for (let i = 0; i < batchSize; i++) {
        const placeholder: GeneratedImage = {
          id: crypto.randomUUID(),
          modelKey,
          modelName: IMAGE_MODELS[modelKey].name,
          prompt,
          aspectRatio: selectedAspect,
          imageUrl: '',
          status: 'generating',
          params: modelParams[modelKey] || {},
        }
        placeholders.push(placeholder)
      }
    }
    
    // Add placeholders to UI immediately
    setGeneratedImages(prev => [...placeholders, ...prev])
    
    // Save all placeholders to database immediately so they persist on refresh
    for (const placeholder of placeholders) {
      await upsertGeneration(placeholder, {
        status: 'generating',
        refImageUrls: currentRefImages.length > 0 ? currentRefImages.map(r => r.dataUrl.substring(0, 100)) : [], // Store indicator that refs exist
        refImagePaths: [],
      })
    }
    
    // Add to queue with captured reference images
    const queueItems = placeholders.map(p => ({ ...p, refImages: currentRefImages }))
    generationQueueRef.current.push(...queueItems)
    
    console.log(`[Queue] Added ${queueItems.length} items, total queue: ${generationQueueRef.current.length}`)
    
    // Start processing queue (if not already running)
    processQueue()
  }

  const toggleFavorite = async (id: string) => {
    const isFav = favorites.has(id)
    setFavorites(prev => {
      const next = new Set(prev)
      if (isFav) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
    setGeneratedImages(prev => prev.map(img => img.id === id ? { ...img, isFavorite: !isFav } : img))

    try {
      await supabase.from('generations').update({ is_favorite: !isFav }).eq('id', id)
    } catch (error) {
      console.error('Favorite update error:', error)
    }
  }

  const deleteImage = async (id: string) => {
    const image = generatedImages.find((img) => img.id === id)
    if (!image || !userId) return

    try {
      if (image.storagePath) {
        await fetch('/api/b2/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: image.storagePath }),
        })
      }

      await supabase.from('generations').delete().eq('id', id)

      setGeneratedImages(prev => prev.filter(img => img.id !== id))
    } catch (error) {
      console.error('Delete error:', error)
    }
  }

  const removeFromCollection = async (itemId: string) => {
    if (!openCollectionId) return
    
    try {
      const res = await fetch(`/api/collections/${openCollectionId}`)
      const data = await res.json()
      const collectionItem = data.collection.collection_items.find(
        (ci: any) => ci.generation_id === itemId && ci.generation_type === 'image'
      )
      
      if (collectionItem) {
        await fetch(`/api/collections/${openCollectionId}/items?itemId=${collectionItem.id}`, {
          method: 'DELETE',
        })
        setCollectionItems(prev => prev.filter(img => img.id !== itemId))
        window.dispatchEvent(new CustomEvent('collection-updated'))
      }
    } catch (error) {
      console.error('Failed to remove from collection:', error)
    }
  }

  const downloadImage = async (image: GeneratedImage) => {
    try {
      if (!image.imageUrl) return
      const proxyUrl = `/api/proxy-image?url=${encodeURIComponent(image.imageUrl)}`
      const response = await fetch(proxyUrl)
      if (!response.ok) throw new Error('Failed to download image')
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `wizardgenie-${image.modelKey}-${Date.now()}.png`
      a.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      console.error('Download error:', error)
    }
  }

  const reuseImage = async (image: GeneratedImage) => {
    setPrompt(image.prompt)
    setSelectedAspect(image.aspectRatio)
    setSelectedModels(new Set([image.modelKey]))
    if (image.params) {
      const params = image.params as Record<string, unknown>
      setModelParams((prev) => ({ ...prev, [image.modelKey]: params }))
    }
    if (image.refImageUrls && image.refImageUrls.length > 0) {
      setReferenceImages([])
      for (const url of image.refImageUrls) {
        try {
          await addReferenceImageFromUrl(url)
        } catch (err) {
          console.error('Reuse ref error:', err)
        }
      }
    } else {
      setReferenceImages([])
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Drag and Drop handlers for reference images
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy'
    }
    setIsDraggingOver(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingOver(false)
  }

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingOver(false)

    const files = e.dataTransfer.files
    if (files && files.length > 0) {
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue
        const dataUrl = await readFileAsDataUrl(file)
        await addReferenceImage(dataUrl, file)
      }
    } else {
      const imageData = e.dataTransfer.getData('application/x-wizardgenie-image')
      if (imageData) {
        const image = JSON.parse(imageData) as GeneratedImage
        try {
          await addReferenceImageFromUrl(image.imageUrl)
        } catch (err) {
          console.error('Drag image error:', err)
          setRefWarning('Could not use that image as a reference. Try again.')
          setTimeout(() => setRefWarning(null), 3000)
        }
        return
      }

      const urlData = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')
      if (urlData && urlData.startsWith('http')) {
        try {
          await addReferenceImageFromUrl(urlData)
        } catch (err) {
          console.error('Drag URL error:', err)
          setRefWarning('Could not use that image as a reference. Try again.')
          setTimeout(() => setRefWarning(null), 3000)
        }
      }
    }
  }

  // Wait for collections to load before showing filtered favorites to avoid flicker
  const baseImages = openCollectionId
    ? collectionItems
    : showFavoritesOnly
      ? (collectionsLoaded 
          ? generatedImages.filter((img) => img.isFavorite && !itemsInCollections.has(img.id))
          : []) // Show empty until collections are loaded
      : generatedImages

  // Apply search filter
  const visibleImages = searchQuery.trim()
    ? baseImages.filter((img) => img.prompt?.toLowerCase().includes(searchQuery.toLowerCase()))
    : baseImages

  // Keyboard navigation for lightbox
  useEffect(() => {
    if (!lightboxImage) return
    
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxImage(null)
      } else if (e.key === 'ArrowLeft') {
        const completedImages = visibleImages.filter(img => img.status === 'completed')
        const currentIndex = completedImages.findIndex(img => img.id === lightboxImage.id)
        if (currentIndex > 0) setLightboxImage(completedImages[currentIndex - 1])
      } else if (e.key === 'ArrowRight') {
        const completedImages = visibleImages.filter(img => img.status === 'completed')
        const currentIndex = completedImages.findIndex(img => img.id === lightboxImage.id)
        if (currentIndex < completedImages.length - 1) setLightboxImage(completedImages[currentIndex + 1])
      }
    }
    
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [lightboxImage, visibleImages])

  const resultsTitle = openCollectionId
    ? openCollectionName
    : showFavoritesOnly
      ? 'Favorites'
      : 'Recent generations'

  return (
    <div className="min-h-screen bg-black flex flex-col md:flex-row">
      {/* Glow background effect */}
      <div className="fixed top-0 right-0 w-[600px] h-[600px] bg-[radial-gradient(circle,rgba(120,160,255,0.08)_0%,transparent_70%)] pointer-events-none -z-10" />

      {/* Warning Toast */}
      {refWarning && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-[3000] bg-[#8fb4ff] text-black px-6 py-3 rounded-full text-sm font-semibold shadow-xl animate-in fade-in slide-in-from-top duration-300">
          {refWarning}
        </div>
      )}

      {/* SIDEBAR - Desktop Models */}
      <aside 
        className={`fixed left-0 top-[64px] bottom-0 w-[280px] bg-[#0a0a0a] border-r border-[#222] z-50 transition-transform duration-300 md:translate-x-0 ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-full flex flex-col overflow-visible">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-[#222]">
            <span className="text-xs text-white font-semibold uppercase tracking-wider">Select Models</span>
            <span className="text-xs text-[#888] tabular-nums">{selectedModels.size} selected</span>
          </div>

          {/* Model List */}
          <div className="flex-1 overflow-y-auto overflow-x-visible custom-scrollbar">
            {MODEL_ORDER.map((key, index) => {
              const model = IMAGE_MODELS[key]
              const isSelected = selectedModels.has(key)
              const isExpanded = expandedModel === key
              const hasParams = Object.keys(model.params).length > 0
              
              return (
                <div key={key} className="relative group/model">
                  <div 
                    className={`flex items-center justify-between px-5 py-3 transition-all ${
                      isSelected 
                        ? 'bg-[#8fb4ff]/10' 
                        : 'hover:bg-white/[0.03]'
                    } ${index !== MODEL_ORDER.length - 1 ? 'border-b border-[#1a1a1a]' : ''}`}
                  >
                    <button
                      onClick={() => toggleModel(key)}
                      className="flex-1 flex items-center gap-3 cursor-pointer text-left overflow-hidden"
                    >
                      <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all ${
                        isSelected 
                          ? 'bg-[#8fb4ff] border-[#8fb4ff]' 
                          : 'border-[#444] group-hover/model:border-[#666]'
                      }`}>
                        {isSelected && (
                          <svg className="w-3 h-3 text-black" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4">
                            <polyline points="20 6 9 17 4 12"></polyline>
                          </svg>
                        )}
                      </div>
                      <div className="flex flex-col overflow-hidden min-w-0">
                        <span className={`text-sm font-semibold truncate ${isSelected ? 'text-white' : 'text-[#ccc]'}`}>
                          {model.name}
                        </span>
                        <div className="flex items-center gap-1.5 text-[10px] text-[#777]">
                          <span className="text-[#8fb4ff] font-semibold">{getModelCredits(key, modelParams[key] || {})} credits</span>
                          <span className="text-[#444]">•</span>
                          <span>{model.refImages?.max || 0} refs</span>
                        </div>
                      </div>
                    </button>

                    {/* Settings button */}
                    {hasParams && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          if (isExpanded) {
                            setExpandedModel(null)
                            setSettingsPopoverPos(null)
                          } else {
                            openSettings(key, e.currentTarget)
                          }
                        }}
                        className={`ml-2 p-2 rounded-lg transition-all cursor-pointer ${
                          isExpanded 
                            ? 'bg-[#8fb4ff] text-black' 
                            : 'text-[#666] hover:text-white hover:bg-white/10'
                        }`}
                        title="Settings"
                      >
                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <circle cx="12" cy="12" r="3"></circle>
                          <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"></path>
                        </svg>
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Footer - Estimated Cost */}
          <div className="px-5 py-4 border-t border-[#222] bg-[#0a0a0a]">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#888] uppercase tracking-wider font-medium">Estimated</span>
              <span className="text-[#8fb4ff] font-bold text-lg tabular-nums">{totalCredits} credits</span>
            </div>
          </div>
        </div>
      </aside>

      {/* MOBILE MODELS - Compact horizontal scroll or list? User says scroll is cumbersome. Let's make it a tiny grid. */}
      <div className="md:hidden pt-20 px-4">
        <div className="bg-[#111] border border-[#333] rounded-xl p-3">
          <button 
            onClick={() => setMobilePickerOpen(!mobilePickerOpen)}
            className="w-full flex items-center justify-between text-xs text-[#d4d4d4]"
          >
            <span>Model Selection ({selectedModels.size})</span>
            <svg className={`w-4 h-4 transition-transform ${mobilePickerOpen ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          
          {mobilePickerOpen && (
            <div className="mt-3 grid grid-cols-2 gap-2 max-h-[300px] overflow-y-auto pt-2 border-t border-[#1a1a1a]">
              {MODEL_ORDER.map(key => {
                const model = IMAGE_MODELS[key]
                const isSelected = selectedModels.has(key)
                return (
                  <button
                    key={key}
                    onClick={() => toggleModel(key)}
                    className={`text-left p-2 rounded-lg border text-[11px] transition-all ${
                      isSelected ? 'bg-[#0f1626] border-[#8fb4ff]/30 text-white' : 'bg-black/20 border-[#333] text-[#999]'
                    }`}
                  >
                    <div className="font-medium truncate">{model.name}</div>
                    <div className="text-[9px] opacity-70 mt-0.5">{getModelCredits(key, modelParams[key] || {})} credits</div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* MAIN CONTENT AREA */}
      <main className="flex-1 md:ml-[280px] relative p-6 md:p-10 pt-20 md:pt-20">
        <section className="max-w-[1000px] mx-auto">
          
          {/* Prompt + Reference Row */}
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-4 mb-4">
            {/* Prompt Box */}
            <div className="bg-[#111] border border-[#333] rounded-xl p-4 flex flex-col">
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe the image you want to create..."
                className="w-full bg-transparent text-white text-base resize-none outline-none min-h-[100px] placeholder:text-[#888]"
              />
              
              {/* Aspect + Quantity Row - Bumped up under prompt */}
              <div className="mt-4 pt-4 border-t border-[#1a1a1a] flex flex-wrap items-center gap-6">
                <div>
                  <div className="text-[9px] text-[#999] uppercase tracking-wider mb-2 font-bold">Aspect Ratio</div>
                <div className="flex gap-1.5 flex-wrap">
                  {Object.keys(ASPECT_RATIOS).map(ratio => {
                    const allowed = isAspectAllowed(ratio, selectedModels)
                    return (
                      <button
                        key={ratio}
                        onClick={() => {
                          if (!allowed) return
                          setSelectedAspect(ratio)
                        }}
                        disabled={!allowed}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${
                          selectedAspect === ratio
                            ? 'bg-white text-black'
                            : allowed
                              ? 'bg-[#111] text-[#bbb] hover:text-white border border-[#333]'
                              : 'bg-[#0e0e0e] text-[#444] border border-[#1b1b1b] opacity-50 cursor-not-allowed'
                        }`}
                      >
                        {ratio}
                      </button>
                    )
                  })}
                </div>
                {aspectWarning && (
                  <div className="mt-2 text-[10px] text-[#8fb4ff] font-semibold uppercase tracking-widest">
                    {aspectWarning}
                  </div>
                )}
                </div>

                <div>
                  <div className="text-[9px] text-[#999] uppercase tracking-wider mb-2 font-bold">Quantity</div>
                  <div className="flex gap-1.5">
                    {[1, 2, 3, 4].map(n => (
                      <button
                        key={n}
                        onClick={() => setBatchSize(n)}
                        className={`w-9 h-9 rounded-lg text-sm font-bold transition-all cursor-pointer ${
                          batchSize === n
                            ? 'bg-white text-black'
                            : 'bg-[#111] text-[#bbb] hover:text-white border border-[#333]'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Compact Reference Drop Zone */}
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border border-dashed rounded-xl p-4 transition-all cursor-pointer flex flex-col h-full min-h-[180px] ${
                isDraggingOver
                  ? 'border-[#8fb4ff] bg-[#8fb4ff]/10'
                  : 'border-[#333] hover:border-[#444] bg-[#111]'
              }`}
            >
              <div className="flex items-center gap-2 text-[#bbb] text-xs mb-3">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                  <circle cx="8.5" cy="8.5" r="1.5"></circle>
                  <polyline points="21 15 16 10 5 21"></polyline>
                </svg>
                Drop references
              </div>

              <div className="flex-1 overflow-y-auto custom-scrollbar">
                {referenceImages.length > 0 ? (
                  <div className="flex gap-2.5 flex-wrap">
                    {referenceImages.map((img, idx) => (
                      <div
                        key={img.id}
                        className={`relative w-14 h-14 rounded-lg overflow-hidden group ${
                          maxRefImages > 0 && idx >= maxRefImages ? 'opacity-40 ring-2 ring-red-500/50' : ''
                        }`}
                      >
                        <img src={img.dataUrl} alt="" className="w-full h-full object-cover" />
                        <button
                          onClick={(e) => { e.stopPropagation(); removeRefImage(img.id) }}
                          className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity cursor-pointer"
                        >
                          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <line x1="18" y1="6" x2="6" y2="18"></line>
                            <line x1="6" y1="6" x2="18" y2="18"></line>
                          </svg>
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-center px-4">
                    <span className="text-[#999] text-[10px] leading-tight font-medium">Click to upload or drag images here</span>
                  </div>
                )}
              </div>

              {referenceImages.length > 0 && (
                <div className={`mt-3 pt-2 border-t border-[#1a1a1a] text-[10px] font-bold ${refImagesExceedLimit ? 'text-red-400' : 'text-[#444]'}`}>
                  {referenceImages.length} / {maxRefImages > 0 ? maxRefImages : '∞'} REFS
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleRefImageUpload}
                className="hidden"
              />
            </div>
          </div>

          {/* GENERATE BUTTON SECTION */}
          <div className="flex items-center justify-between gap-6 mt-4 mb-16">
            {/* Credits Display */}
            <div className="flex items-center gap-4">
              <span className="text-xs text-[#888] uppercase tracking-wider font-medium">Estimated</span>
              <span className="text-[#8fb4ff] font-bold text-lg tabular-nums">{totalCredits} credits</span>
            </div>
            
            {/* Generate Button */}
            <button
              onClick={generateImages}
              disabled={!prompt.trim() || selectedModels.size === 0}
              className={`generate-button ${
                selectedModels.size === 0 ? 'generate-button-disabled' : ''
              }`}
            >
              {selectedModels.size === 0
                ? 'Select a Model'
                : `Generate ${selectedModels.size * batchSize} Image${selectedModels.size * batchSize > 1 ? 's' : ''}`
              }
            </button>
          </div>

          {/* Results Section */}
          <div className="flex flex-wrap items-center justify-between gap-4 mb-8 pb-4 border-b border-[#1a1a1a]">
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-medium text-white tracking-tight">{resultsTitle}</h2>
              {openCollectionId && (
                <button
                  onClick={() => {
                    setOpenCollectionId(null)
                    setOpenCollectionName('')
                  }}
                  className="text-[10px] font-bold uppercase tracking-widest text-[#8fb4ff] border border-[#8fb4ff]/40 rounded-full px-3 py-1 hover:bg-[#8fb4ff]/10 transition-all cursor-pointer"
                >
                  Back to Favorites
                </button>
              )}
            </div>
            <div className="flex items-center gap-6">
              {/* Search */}
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search prompts..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="bg-[#111] border border-[#333] rounded-lg px-3 py-1.5 pl-8 text-xs text-white placeholder-[#999] w-44 focus:border-[#8fb4ff]/50 focus:outline-none transition-colors"
                />
                <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#999]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8"></circle>
                  <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#999] hover:text-white transition-colors"
                  >
                    <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="18" y1="6" x2="6" y2="18"></line>
                      <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3 text-[11px] text-[#999] uppercase tracking-widest font-bold">
                <span>Grid</span>
                <input
                  type="range"
                  min={2}
                  max={5}
                  step={1}
                  value={gridColumns}
                  onChange={(e) => setGridColumns(Number(e.target.value))}
                  className="w-28 accent-[#8fb4ff] h-1 bg-[#333] rounded-full appearance-none cursor-pointer"
                />
                <span className="text-[#8fb4ff]">{gridColumns}</span>
              </div>
              <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest font-bold">
                <button
                  onClick={() => {
                    setShowFavoritesOnly(false)
                    setOpenCollectionId(null)
                    setOpenCollectionName('')
                  }}
                  className={`px-2 py-1 rounded-full border ${
                    showFavoritesOnly ? 'border-[#333] text-[#bbb]' : 'border-[#8fb4ff]/50 text-[#8fb4ff]'
                  }`}
                >
                  All
                </button>
                <button
                  onClick={() => {
                    setShowFavoritesOnly(true)
                    setOpenCollectionId(null)
                    setOpenCollectionName('')
                  }}
                  className={`px-2 py-1 rounded-full border ${
                    showFavoritesOnly ? 'border-[#8fb4ff]/50 text-[#8fb4ff]' : 'border-[#333] text-[#bbb]'
                  }`}
                >
                  Favorites
                </button>
              </div>
              <span className="text-[11px] text-[#999] uppercase tracking-widest font-bold">{visibleImages.filter(i => i.status === 'completed').length} images</span>
            </div>
          </div>

          <div
            className="grid gap-6 pb-20"
            style={{ gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))` }}
          >
            {(openCollectionId && isLoadingCollection) || (showFavoritesOnly && !collectionsLoaded) ? (
              <div className="col-span-full flex items-center justify-center py-16">
                <div className="w-8 h-8 border-2 border-[#8fb4ff]/20 border-t-[#8fb4ff] rounded-full animate-spin" />
              </div>
            ) : visibleImages.length === 0 ? (
              <div className="col-span-full flex flex-col items-center justify-center py-20 text-center">
                <div className="text-[#333] mb-4">
                  <svg className="w-16 h-16 mx-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <path d="M21 15l-5-5L5 21" />
                  </svg>
                </div>
                <p className="text-[#999] text-sm">
                  {showFavoritesOnly ? 'No favorites yet' : openCollectionId ? 'This collection is empty' : 'No generations yet'}
                </p>
                <p className="text-[#444] text-xs mt-2">
                  {showFavoritesOnly ? 'Click the heart icon on any image to add it to favorites' : 'Generate some images to get started'}
                </p>
              </div>
            ) : (
              visibleImages.map(image => (
              <div
                key={image.id}
                draggable={image.status === 'completed'}
                onDragStart={(e) => {
                  if (image.status !== 'completed') {
                    e.preventDefault()
                    return
                  }
                  // Always allow dragging for reference images
                  e.dataTransfer.setData('application/x-wizardgenie-image', JSON.stringify(image))
                  e.dataTransfer.setData('text/plain', image.imageUrl)
                  // In favorites, also set the item data for collection drops
                  if (showFavoritesOnly) {
                    e.dataTransfer.setData('application/x-wizardgenie-item', JSON.stringify(image))
                  }
                  // Allow both copy and move so reference drop and collection drop both work
                  e.dataTransfer.effectAllowed = 'copyMove'
                }}
                onClick={(e) => {
                  if (image.status === 'completed') {
                    e.preventDefault()
                    setLightboxImage(image)
                  }
                }}
                className={`relative bg-[#111] border border-[#1a1a1a] rounded-2xl overflow-hidden group ${
                  image.status === 'completed' ? 'cursor-grab active:cursor-grabbing' : ''
                }`}
                style={{ aspectRatio: image.aspectRatio.replace(':', '/') }}
              >
                {image.status === 'generating' ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/40 backdrop-blur-sm">
                    <div className="w-12 h-12 border-2 border-[#8fb4ff]/20 border-t-[#8fb4ff] rounded-full animate-spin" />
                    <span className="text-[11px] font-bold text-[#999] uppercase tracking-[0.2em]">{image.modelName}</span>
                  </div>
                ) : image.status === 'failed' ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
                    <svg className="w-10 h-10 text-red-500/40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <circle cx="12" cy="12" r="10"></circle>
                      <line x1="12" y1="8" x2="12" y2="12"></line>
                      <line x1="12" y1="16" x2="12.01" y2="16"></line>
                    </svg>
                    <span className="text-sm text-red-400 font-medium">Generation Failed</span>
                    <p className="text-[10px] text-[#999] mt-1">{image.error || 'Unknown error'}</p>
                    <button onClick={() => deleteImage(image.id)} className="text-[10px] text-[#999] hover:text-white mt-4 uppercase tracking-widest font-bold cursor-pointer">Remove</button>
                  </div>
                ) : (
                  <>
                    {/* Image - draggable=false so parent div handles drag */}
                    <img
                      src={image.thumbnailUrl || image.imageUrl}
                      alt={image.prompt}
                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.05]"
                      draggable={false}
                    />

                    {/* Model badge - pointer-events-none to allow dragging */}
                    <div className="absolute top-4 left-4 flex items-center gap-2 pointer-events-none">
                      <div className="px-3 py-1 rounded-full bg-black/60 backdrop-blur text-[10px] text-[#8fb4ff] font-bold uppercase tracking-widest">
                        {image.modelName}
                      </div>
                      {/* Cost badge - shows on hover */}
                      {IMAGE_MODELS[image.modelKey] && (
                        <div 
                          className="px-2.5 py-1 rounded-full bg-black/60 backdrop-blur text-[10px] text-emerald-400 font-semibold opacity-0 group-hover:opacity-100 transition-opacity" 
                          title={`Credits: ${image.cost ? Math.round(image.cost * CREDITS_PER_DOLLAR) : getModelCredits(image.modelKey, image.params ?? {})} per image${image.metrics?.predict_time ? ` | Time: ${(image.metrics.predict_time as number).toFixed(2)}s` : ''}`}
                        >
                          {image.cost ? Math.round(image.cost * CREDITS_PER_DOLLAR) : getModelCredits(image.modelKey, image.params ?? {})}
                        </div>
                      )}
                    </div>
                    
                    {/* Hover Overlay - pointer-events-none allows dragging through it */}
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-all duration-300 flex flex-col justify-between pointer-events-none"
                      style={{ padding: overlayPadding }}
                    >
                      <div />
                      
                      <div className="flex items-end justify-between pointer-events-auto">
                        <div className="flex gap-2.5">
                          <button
                            onClick={(e) => { e.stopPropagation(); downloadImage(image) }}
                            title="Download"
                            className="rounded-full bg-white/10 backdrop-blur-xl border border-white/10 flex items-center justify-center text-white hover:bg-white/20 transition-all cursor-pointer"
                            style={{ width: iconButtonSize, height: iconButtonSize }}
                          >
                            <svg style={{ width: iconSvgSize, height: iconSvgSize }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); setLightboxImage(image) }}
                            title="Zoom"
                            className="rounded-full bg-white/10 backdrop-blur-xl border border-white/10 flex items-center justify-center text-white hover:bg-white/20 transition-all cursor-pointer"
                            style={{ width: iconButtonSize, height: iconButtonSize }}
                          >
                            <svg style={{ width: iconSvgSize, height: iconSvgSize }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); reuseImage(image) }}
                            title="Reuse"
                            className="rounded-full bg-white/10 backdrop-blur-xl border border-white/10 flex items-center justify-center text-white hover:bg-[#8fb4ff] hover:text-black transition-all cursor-pointer"
                            style={{ width: iconButtonSize, height: iconButtonSize }}
                          >
                            <svg style={{ width: iconSvgSize, height: iconSvgSize }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 2v6h-6"></path><path d="M3 12a9 9 0 0 1 15-6.7L21 8"></path></svg>
                          </button>
                        </div>
                        <div className="flex gap-2.5">
                          <button
                            onClick={(e) => { e.stopPropagation(); toggleFavorite(image.id) }}
                            title="Favorite"
                            className={`rounded-full backdrop-blur-xl border border-white/10 flex items-center justify-center transition-all cursor-pointer ${favorites.has(image.id) ? 'bg-[#8fb4ff] text-black border-[#8fb4ff]' : 'bg-white/10 text-white hover:bg-white/20'}`}
                            style={{ width: iconButtonSize, height: iconButtonSize }}
                          >
                            <svg style={{ width: iconSvgSize, height: iconSvgSize }} viewBox="0 0 24 24" fill={favorites.has(image.id) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                          </button>
                          {/* Debug button - shows Replicate response */}
                          <button
                            onClick={(e) => { e.stopPropagation(); setDebugImage(image) }}
                            title="Debug Info"
                            className="rounded-full bg-white/10 backdrop-blur-xl border border-white/10 flex items-center justify-center text-white hover:bg-amber-500 hover:text-black transition-all cursor-pointer"
                            style={{ width: iconButtonSize, height: iconButtonSize }}
                          >
                            <svg style={{ width: iconSvgSize, height: iconSvgSize }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20h.01"></path><path d="M8.5 14c-.3-1.3-.5-2.7-.5-4 0-2.8 1.8-5 4-5s4 2.2 4 5c0 1.3-.2 2.7-.5 4"></path><path d="M5 4h2"></path><path d="M4 8h3"></path><path d="M4 12h3"></path><path d="M17 4h2"></path><path d="M17 8h3"></path><path d="M17 12h3"></path></svg>
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); deleteImage(image.id) }}
                            title="Delete"
                            className="rounded-full bg-white/10 backdrop-blur-xl border border-white/10 flex items-center justify-center text-white hover:bg-red-500/60 transition-all cursor-pointer"
                            style={{ width: iconButtonSize, height: iconButtonSize }}
                          >
                            <svg style={{ width: iconSvgSize, height: iconSvgSize }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                          </button>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
              ))
            )}
            
            {!openCollectionId && visibleImages.length === 0 && [1, 2, 3, 4].map(i => (
              <div key={i} className="bg-[#111] rounded-2xl aspect-square flex items-center justify-center border border-[#111]">
                <div className="w-12 h-[1px] bg-white/5" />
              </div>
            ))}
            {openCollectionId && !isLoadingCollection && visibleImages.length === 0 && (
              <div className="col-span-full text-center py-20 text-[#999]">
                <p>No items in this collection yet.</p>
                <p className="text-[10px] mt-2">Drag favorites here to add them.</p>
              </div>
            )}
          </div>
          {!openCollectionId && isLoadingMore && (
            <div className="flex items-center justify-center pb-10">
              <div className="w-6 h-6 border-2 border-[#8fb4ff]/20 border-t-[#8fb4ff] rounded-full animate-spin" />
            </div>
          )}

          {/* Collections Manager - always render to preload data, but only show when viewing favorites */}
          <div className={showFavoritesOnly ? '' : 'hidden'}>
            <CollectionsManager
              onItemsInCollectionsChange={(items) => {
                setItemsInCollections(items)
                setCollectionsLoaded(true)
              }}
              onCollectionClick={(id, name) => {
                setShowFavoritesOnly(true)
                setOpenCollectionId(id)
                setOpenCollectionName(name)
              }}
              generationType="image"
            />
          </div>
        </section>
      </main>

      {/* Lightbox */}
      {/* Debug Panel Modal */}
      {debugImage && (
        <div className="fixed inset-0 bg-black/90 z-[2000] flex items-center justify-center backdrop-blur-xl p-8" onClick={() => setDebugImage(null)}>
          <div 
            className="bg-[#111] border border-[#333] rounded-xl max-w-3xl w-full max-h-[80vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#333]">
              <h3 className="text-lg font-semibold text-white">Replicate API Response Debug</h3>
              <button 
                onClick={() => setDebugImage(null)}
                className="text-[#888] hover:text-white transition-colors"
              >
                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
            <div className="p-6 overflow-y-auto custom-scrollbar">
              <div className="space-y-4">
                <div>
                  <h4 className="text-sm font-semibold text-[#8fb4ff] mb-2">Image Info</h4>
                  <div className="bg-black/50 rounded-lg p-4 text-sm">
                    <div className="grid grid-cols-2 gap-2 text-[#ccc]">
                      <span className="text-[#888]">ID:</span>
                      <span className="font-mono text-xs">{debugImage.id}</span>
                      <span className="text-[#888]">Model:</span>
                      <span>{debugImage.modelName}</span>
                      <span className="text-[#888]">Status:</span>
                      <span className={debugImage.status === 'completed' ? 'text-emerald-400' : 'text-amber-400'}>{debugImage.status}</span>
                    </div>
                  </div>
                </div>
                
                <div>
                  <h4 className="text-sm font-semibold text-emerald-400 mb-2">Metrics (from Replicate)</h4>
                  <pre className="bg-black/50 rounded-lg p-4 text-xs text-[#ccc] overflow-x-auto font-mono">
                    {debugImage.metrics ? JSON.stringify(debugImage.metrics, null, 2) : 'No metrics available'}
                  </pre>
                </div>

                <div>
                  <h4 className="text-sm font-semibold text-amber-400 mb-2">Full Replicate Response</h4>
                  <pre className="bg-black/50 rounded-lg p-4 text-xs text-[#ccc] overflow-x-auto font-mono max-h-64">
                    {debugImage.replicateResponse ? JSON.stringify(debugImage.replicateResponse, null, 2) : 'No response data (generate a new image to capture this)'}
                  </pre>
                </div>

                {/* Fetch fresh data from Replicate */}
                {debugImage.predictionId && (
                  <div>
                    <button
                      onClick={async () => {
                        try {
                          const res = await fetch('/api/replicate', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'get', predictionId: debugImage.predictionId }),
                          })
                          const data = await res.json()
                          alert('Check browser console (F12) for full response!\n\nQuick summary:\n' + JSON.stringify(data, null, 2).slice(0, 500))
                          console.log('[Debug] Full prediction from Replicate API:', data)
                        } catch (err) {
                          console.error('Failed to fetch:', err)
                        }
                      }}
                      className="w-full py-2 px-4 bg-amber-500 text-black font-semibold rounded-lg hover:bg-amber-400 transition-colors"
                    >
                      🔍 Fetch Fresh Data from Replicate API
                    </button>
                    <p className="text-xs text-[#666] mt-2">This will query Replicate directly using the prediction ID to see ALL available fields including any cost data.</p>
                  </div>
                )}

                <div className="text-xs text-[#666] mt-4">
                  <p>💡 Look for fields like <code className="text-amber-400">cost</code>, <code className="text-amber-400">billing</code>, <code className="text-amber-400">price</code>, or <code className="text-amber-400">credits</code> in the response above.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {lightboxImage && (
        <div className="fixed inset-0 bg-black/95 z-[2000] flex items-center justify-center backdrop-blur-2xl" onClick={() => setLightboxImage(null)}>
          {/* Left arrow navigation */}
          <button 
            onClick={(e) => {
              e.stopPropagation()
              const completedImages = visibleImages.filter(img => img.status === 'completed')
              const currentIndex = completedImages.findIndex(img => img.id === lightboxImage.id)
              if (currentIndex > 0) setLightboxImage(completedImages[currentIndex - 1])
            }}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-[#444] hover:text-white cursor-pointer p-4 transition-colors z-10"
          >
            <svg className="w-10 h-10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
          </button>
          
          {/* Right arrow navigation */}
          <button 
            onClick={(e) => {
              e.stopPropagation()
              const completedImages = visibleImages.filter(img => img.status === 'completed')
              const currentIndex = completedImages.findIndex(img => img.id === lightboxImage.id)
              if (currentIndex < completedImages.length - 1) setLightboxImage(completedImages[currentIndex + 1])
            }}
            className="absolute right-4 top-1/2 -translate-y-1/2 text-[#444] hover:text-white cursor-pointer p-4 transition-colors z-10"
          >
            <svg className="w-10 h-10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
          </button>

          <div className="max-w-6xl w-full flex flex-col items-center px-16" onClick={(e) => e.stopPropagation()}>
            <img src={lightboxImage.imageUrl} alt={lightboxImage.prompt} className="max-h-[80vh] object-contain rounded-xl shadow-[0_0_100px_rgba(143,180,255,0.1)]" />
            <div className="mt-4 text-center w-full max-w-4xl">
              <div className="flex items-center justify-center gap-2 mb-3">
                <span className="text-[9px] font-bold text-[#8fb4ff] uppercase tracking-[0.15em] bg-[#8fb4ff]/10 px-2.5 py-0.5 rounded-full border border-[#8fb4ff]/20">{lightboxImage.modelName}</span>
                <span className="text-[9px] font-bold text-[#999] uppercase tracking-[0.15em] bg-white/5 px-2.5 py-0.5 rounded-full border border-white/10">{lightboxImage.aspectRatio}</span>
              </div>
              <p className="text-[#d4d4d4] text-xs leading-relaxed truncate px-4" title={lightboxImage.prompt}>{lightboxImage.prompt}</p>
              <div className="flex justify-center gap-3 mt-4">
                <button onClick={() => { reuseImage(lightboxImage); setLightboxImage(null) }} className="px-6 py-2 bg-white text-black rounded-lg text-xs font-bold cursor-pointer hover:scale-[1.02] active:scale-[0.98] transition-all">Use Prompt</button>
                <button onClick={() => navigator.clipboard.writeText(lightboxImage.prompt)} className="px-6 py-2 border border-[#333] text-white rounded-lg text-xs font-bold cursor-pointer hover:border-white transition-all">Copy</button>
                <button onClick={() => downloadImage(lightboxImage)} className="px-6 py-2 border border-[#333] text-white rounded-lg text-xs font-bold cursor-pointer hover:border-white transition-all">Download</button>
              </div>
            </div>
          </div>
          <button onClick={() => setLightboxImage(null)} className="absolute top-6 right-6 text-[#444] hover:text-white cursor-pointer p-2 transition-colors">
            <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
      )}

      {/* Global Settings Popover */}
      {expandedModel && settingsPopoverPos && (() => {
        const model = IMAGE_MODELS[expandedModel]
        if (!model || Object.keys(model.params).length === 0) return null
        return (
          <div
            className="fixed inset-0 z-[2500]"
            onClick={() => {
              setExpandedModel(null)
              setSettingsPopoverPos(null)
            }}
          >
            <div
              className="absolute w-[260px] bg-[#0b0f1a] border border-[#2a3350] rounded-xl p-4 shadow-[0_20px_60px_rgba(0,0,0,0.6)] space-y-4 overflow-y-auto"
              style={{ top: settingsPopoverPos.top, left: settingsPopoverPos.left }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-bold text-white uppercase tracking-wider">{model.name} Settings</span>
                <button
                  onClick={() => {
                    setExpandedModel(null)
                    setSettingsPopoverPos(null)
                  }}
                  className="text-[#999] hover:text-white cursor-pointer"
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
              </div>
              {Object.entries(model.params).map(([pKey, p]) => (
                <div key={pKey} className="space-y-1.5">
                  <label className="text-[9px] text-[#bbb] uppercase tracking-wider font-bold">{p.label}</label>
                  {p.type === 'enum' ? (
                    <select
                      value={(modelParams[expandedModel]?.[pKey] as string) ?? p.default}
                      onChange={(e) => setModelParams(prev => ({ ...prev, [expandedModel]: { ...prev[expandedModel], [pKey]: e.target.value } }))}
                      className="w-full bg-black border border-[#333] rounded-md px-2 py-1.5 text-xs text-white outline-none focus:border-[#8fb4ff] cursor-pointer"
                    >
                      {p.options?.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  ) : p.type === 'bool' ? (
                    <div className="space-y-1">
                      <button
                        onClick={() => setModelParams(prev => ({ ...prev, [expandedModel]: { ...prev[expandedModel], [pKey]: !(prev[expandedModel]?.[pKey] ?? p.default) } }))}
                        className={`w-full py-2 rounded-md text-[11px] font-bold transition-colors cursor-pointer border relative ${
                          (modelParams[expandedModel]?.[pKey] ?? p.default) ? 'bg-[#8fb4ff] text-black border-[#8fb4ff]' : 'bg-[#111] text-[#bbb] border-[#333]'
                        }`}
                      >
                        <div className="absolute left-2 top-1/2 -translate-y-1/2 text-[8px] text-opacity-60">
                          {(modelParams[expandedModel]?.[pKey] ?? p.default) ? 'ON' : 'OFF'}
                        </div>
                        <div>{(modelParams[expandedModel]?.[pKey] ?? p.default) ? 'ENABLED' : 'DISABLED'}</div>
                      </button>
                      <div className="text-[8px] text-[#999] text-center">
                        {(modelParams[expandedModel]?.[pKey] ?? p.default) ? '✓ Currently active' : '○ Currently inactive'}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min={p.min}
                        max={p.max}
                        step={p.step || 1}
                        value={(modelParams[expandedModel]?.[pKey] as number) ?? p.default}
                        onChange={(e) => setModelParams(prev => ({ ...prev, [expandedModel]: { ...prev[expandedModel], [pKey]: Number(e.target.value) } }))}
                        className="flex-1 accent-[#8fb4ff] h-1 bg-[#333] rounded-full appearance-none cursor-pointer"
                      />
                      <span className="text-[10px] font-mono text-[#8fb4ff] w-8 text-right font-bold">{String(modelParams[expandedModel]?.[pKey] ?? p.default)}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )
      })()}


    </div>
  )
}
