'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { VIDEO_MODELS, getVideoCredits, calculateVideoCredits, getVideoDuration, type VideoModel } from '@/lib/video-models'
import { createClient } from '@/lib/supabase/client'
import debounce from 'lodash/debounce'
import CollectionsManager from '@/components/CollectionsManager'

// Helper to get current params for a model for credit calculation
function getModelCreditParams(model: VideoModel, modelParams: Record<string, Record<string, unknown>>): Record<string, unknown> {
  const params = modelParams[model.id] || {}
  return {
    duration: Number(params.duration) || Number(model.params.duration?.default) || 5,
    resolution: params.resolution || model.params.resolution?.default || '720p',
    interpolate_output: params.interpolate_output ?? model.params.interpolate_output?.default ?? false,
    with_audio: params.with_audio ?? model.params.with_audio?.default ?? false,
    num_frames: Number(params.num_frames) || Number(model.params.num_frames?.default) || 81,
    frames_per_second: Number(params.frames_per_second) || Number(model.params.frames_per_second?.default) || 16,
    disable_safety_checker: params.disable_safety_checker ?? model.params.disable_safety_checker?.default ?? true,
  }
}

interface VideoSchema {
  refs: Array<{
    key: string
    type: string | null
    maxItems: number | null
  }>
  inputs: Array<{
    key: string
    title: string
    type: string | null
    enum: string[] | null
    default: unknown
    minimum: number | null
    maximum: number | null
    description: string | null
  }>
}

interface GeneratedVideo {
  id: string
  modelId: string
  modelName: string
  prompt: string
  videoUrl: string
  storagePath?: string | null
  refImageUrls?: string[]
  refImagePaths?: string[]
  isFavorite?: boolean
  params?: Record<string, unknown>
  status: 'generating' | 'completed' | 'failed'
  error?: string
  pollUrl?: string | null
  predictionId?: string | null
}

interface ReferenceImage {
  id: string
  file?: File
  dataUrl: string
}

export default function VideoPage() {
  const supabase = createClient()
  const [userId, setUserId] = useState<string | null>(null)
  const [profile, setProfile] = useState<any>(null)
  const [isInitialized, setIsInitialized] = useState(false)
  const [prompt, setPrompt] = useState('')
  const [selectedModels, setSelectedModels] = useState<Set<string>>(new Set([VIDEO_MODELS[0].id]))
  const [modelParams, setModelParams] = useState<Record<string, Record<string, unknown>>>({})
  const [modelSchemas, setModelSchemas] = useState<Record<string, VideoSchema>>({})
  const [expandedModel, setExpandedModel] = useState<string | null>(null)
  const [settingsPopoverOpen, setSettingsPopoverOpen] = useState(false)
  const [batchSize, setBatchSize] = useState(1)
  const [gridColumns, setGridColumns] = useState(2)

  const [referenceImages, setReferenceImages] = useState<ReferenceImage[]>([])
  const [aspectRatio, setAspectRatio] = useState('16:9') // For T2V mode
  const [isDraggingOver, setIsDraggingOver] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [libraryImages, setLibraryImages] = useState<Array<{ id: string; url: string; modelName: string }>>([])

  const [generatedVideos, setGeneratedVideos] = useState<GeneratedVideo[]>([])
  const [isGenerating, setIsGenerating] = useState(false)
  const [videoDims, setVideoDims] = useState<Record<string, { w: number; h: number }>>({})
  const [favorites, setFavorites] = useState<Set<string>>(new Set())
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false)
  const [itemsInCollections, setItemsInCollections] = useState<Set<string>>(new Set())
  const [openCollectionId, setOpenCollectionId] = useState<string | null>(null)
  const [openCollectionName, setOpenCollectionName] = useState<string>('')
  const [collectionItems, setCollectionItems] = useState<GeneratedVideo[]>([])
  const [isLoadingCollection, setIsLoadingCollection] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const pollingIdsRef = useRef<Set<string>>(new Set())

  // Helper: Get parameter description/tooltip
  const getParamTooltip = (key: string): string | null => {
    const tooltips: Record<string, string> = {
      'sample_shift': 'Controls the sampling pattern. Higher values can add more variation and detail to the video.',
      'interpolate_output': 'Generates additional frames between keyframes to create smoother motion and higher frame rates.',
      'num_frames': 'Total number of frames to generate. Combined with FPS, this determines video length.',
      'fps': 'Frames per second - how many frames play each second. Higher = smoother but shorter videos.',
    }
    return tooltips[key] || null
  }

  // Helper: Calculate video duration
  const calculateVideoDuration = (): string | null => {
    if (!expandedModel) return null
    const params = modelParams[expandedModel] || {}
    const numFrames = params['num_frames'] as number | undefined
    const fps = params['fps'] as number | undefined
    
    if (numFrames && fps && fps > 0) {
      const seconds = numFrames / fps
      return `${seconds.toFixed(1)}s`
    }
    return null
  }

  // Load profile, preferences, and videos on mount
  useEffect(() => {
    async function loadProfile() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      setUserId(user.id)

      // Load profile and preferences
      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single()
      
      if (profileData) {
        setProfile(profileData)
        const prefs = profileData.preferences || {}
        
        // Apply saved video preferences
        if (prefs.videoSelectedModels && prefs.videoSelectedModels.length > 0) {
          setSelectedModels(new Set(prefs.videoSelectedModels))
        }
        if (prefs.videoBatchSize) setBatchSize(prefs.videoBatchSize)
        if (prefs.videoModelParams) setModelParams(prefs.videoModelParams)
        if (prefs.videoGridColumns) setGridColumns(prefs.videoGridColumns)
      }

      // Load library images
      const { data } = await supabase
        .from('generations')
        .select('id, image_url, thumbnail_url, model_name')
        .order('created_at', { ascending: false })
        .limit(24)
      if (data) {
        setLibraryImages(data.map((g: any) => ({
          id: g.id,
          url: g.thumbnail_url || g.image_url,
          modelName: g.model_name
        })))
      }

      // Load video generations
      const { data: videos } = await supabase
        .from('video_generations')
        .select('*')
        .order('created_at', { ascending: false })
      if (videos) {
        const loaded = videos.map((v: any) => ({
          id: v.id,
          modelId: v.model_id,
          modelName: v.model_name,
          prompt: v.prompt || '',
          videoUrl: v.video_url || '',
          storagePath: v.storage_path,
          refImageUrls: v.metadata?.ref_image_urls || [],
          refImagePaths: v.metadata?.ref_image_paths || [],
          isFavorite: v.is_favorite,
          params: v.metadata?.params || {},
          status: (v.status || 'completed') as GeneratedVideo['status'],
          error: v.error || undefined,
          pollUrl: v.poll_url || null,
          predictionId: v.prediction_id || null,
        }))
        setGeneratedVideos(loaded)
        setFavorites(new Set(loaded.filter((v: GeneratedVideo) => v.isFavorite).map((v: GeneratedVideo) => v.id)))

        // Resume pending generations
        const pending = loaded.filter((v: GeneratedVideo) => v.status === 'generating')
        if (pending.length > 0) {
          setIsGenerating(true)
          pending.forEach((generation: GeneratedVideo) => {
            // If we have a pollUrl, use it directly
            if (generation.pollUrl) {
              startVideoPolling(generation, generation.pollUrl, generation.predictionId)
            } 
            // If we have a predictionId but no pollUrl, construct the pollUrl
            else if (generation.predictionId) {
              const constructedPollUrl = `https://api.replicate.com/v1/predictions/${generation.predictionId}`
              startVideoPolling(generation, constructedPollUrl, generation.predictionId)
            }
            // If neither exists, the job was lost during API call - mark as failed
            else {
              setGeneratedVideos((prev) =>
                prev.map((v) => v.id === generation.id 
                  ? { ...v, status: 'failed', error: 'Job lost during API call - please retry' } 
                  : v
                )
              )
              // Update database
              supabase.from('video_generations')
                .update({ status: 'failed', error: 'Job lost during API call - please retry' })
                .eq('id', generation.id)
                .then(() => {})
            }
          })
        }
      }

      setIsInitialized(true)
    }
    loadProfile()
  }, [])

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
            .filter((item: any) => item.generation_type === 'video')
            .map((item: any) => item.generation_id)
          if (itemIds.length === 0) {
            setCollectionItems([])
            setIsLoadingCollection(false)
            return
          }
          const { data: items } = await supabase
            .from('video_generations')
            .select('*')
            .in('id', itemIds)
          if (items) {
            const mapped = items.map((v: any) => ({
              id: v.id,
              modelId: v.model_id,
              modelName: v.model_name,
              prompt: v.prompt || '',
              videoUrl: v.video_url || '',
              storagePath: v.storage_path,
              refImageUrls: v.metadata?.ref_image_urls || [],
              refImagePaths: v.metadata?.ref_image_paths || [],
              isFavorite: v.is_favorite,
              params: v.metadata?.params || {},
              status: (v.status || 'completed') as GeneratedVideo['status'],
              error: v.error || undefined,
              pollUrl: v.poll_url || null,
              predictionId: v.prediction_id || null,
            }))
            const byId = new Map(mapped.map((item: GeneratedVideo) => [item.id, item]))
            const ordered = itemIds.map((id: string) => byId.get(id)).filter(Boolean) as GeneratedVideo[]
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

  useEffect(() => {
    VIDEO_MODELS.forEach((model) => {
      fetchSchema(model.id)
    })
  }, [])

  // Debounced save preferences to Supabase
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
      videoSelectedModels: Array.from(selectedModels),
      videoBatchSize: batchSize,
      videoModelParams: modelParams,
      videoGridColumns: gridColumns,
    }
    savePreferences(currentPrefs)
  }, [selectedModels, batchSize, modelParams, gridColumns, isInitialized, userId, savePreferences])

  const toggleModel = (modelId: string) => {
    const next = new Set(selectedModels)
    if (next.has(modelId)) {
      // Allow unselecting even the last model
      next.delete(modelId)
    } else {
      next.add(modelId)
    }
    setSelectedModels(next)
  }

  const fetchSchema = async (modelId: string) => {
    if (modelSchemas[modelId]) return
    const res = await fetch(`/api/replicate/schema?model=${encodeURIComponent(modelId)}`)
    const data = await res.json()
    if (res.ok) {
      setModelSchemas((prev) => ({ ...prev, [modelId]: data }))
    }
  }

  const openSettings = (modelId: string) => {
    setExpandedModel(modelId)
    setSettingsPopoverOpen(true)
    fetchSchema(modelId)
  }

  const addReferenceImage = async (file: File) => {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = reject
      reader.readAsDataURL(file)
    })
    setReferenceImages((prev) => [...prev, { id: crypto.randomUUID(), file, dataUrl }])
  }

  const removeReferenceImage = (id: string) => {
    setReferenceImages((prev) => prev.filter((img) => img.id !== id))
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
    setReferenceImages((prev) => [...prev, { id: crypto.randomUUID(), dataUrl, file: new File([blob], `ref-${Date.now()}.png`, { type: blob.type || 'image/png' }) }])
  }

  const uploadStartImages = async () => {
    if (!userId || referenceImages.length === 0) return []
    const uploads = referenceImages.map(async (ref, idx) => {
      if (ref.dataUrl.startsWith('http')) {
        return { url: ref.dataUrl, key: null }
      }
      const res = await fetch('/api/b2/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileData: ref.dataUrl,
          contentType: ref.file?.type || 'image/png',
          filename: `video-ref-${idx + 1}.png`,
          userId,
          generationId: ref.id,
          keyPrefix: 'video-references'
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

  const uploadVideoToB2 = async (generationId: string, videoUrl: string) => {
    if (!userId) throw new Error('User not found')
    const res = await fetch('/api/b2/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageUrl: videoUrl,
        userId,
        generationId,
        keyPrefix: 'videos',
        filename: `${generationId}.mp4`
      }),
    })
    const data = await res.json()
    if (!res.ok || data.error || !data.publicUrl) {
      throw new Error(data.error || 'Video upload failed')
    }
    return { publicUrl: data.publicUrl as string, storageKey: data.key as string }
  }

  const upsertVideoGeneration = async (
    video: GeneratedVideo,
    {
      videoUrl,
      storageKey,
      status,
      error,
      pollUrl,
      predictionId,
      refImageUrls,
      refImagePaths,
    }: {
      videoUrl?: string
      storageKey?: string | null
      status?: GeneratedVideo['status']
      error?: string | null
      pollUrl?: string | null
      predictionId?: string | null
      refImageUrls?: string[]
      refImagePaths?: string[]
    } = {}
  ) => {
    if (!userId) return
    const finalRefUrls = refImageUrls ?? video.refImageUrls ?? []
    const finalRefPaths = refImagePaths ?? video.refImagePaths ?? []
    const finalVideoUrl = videoUrl ?? video.videoUrl ?? ''

    const metadata = {
      params: video.params || {},
      ref_image_urls: finalRefUrls,
      ref_image_paths: finalRefPaths,
    }

    const { error: upsertError } = await supabase.from('video_generations').upsert(
      {
        id: video.id,
        user_id: userId,
        model_id: video.modelId,
        model_name: video.modelName,
        prompt: video.prompt || '',
        video_url: finalVideoUrl || null,
        storage_path: storageKey ?? video.storagePath ?? null,
        metadata,
        status: status ?? video.status ?? 'completed',
        error: error ?? video.error ?? null,
        poll_url: pollUrl ?? video.pollUrl ?? null,
        prediction_id: predictionId ?? video.predictionId ?? null,
      },
      { onConflict: 'id' }
    )

    if (upsertError) {
      console.error('Save video generation error:', upsertError)
    }
  }

  const startVideoPolling = async (video: GeneratedVideo, pollUrl: string, predictionId?: string | null) => {
    if (pollingIdsRef.current.has(video.id)) return
    pollingIdsRef.current.add(video.id)
    setIsGenerating(true)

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
            body: JSON.stringify({ action: 'poll', pollUrl }),
          })
          result = await pollRes.json()
        } catch (fetchError) {
          console.error(`[Poll] Fetch error for video ${video.id}:`, fetchError)
          continue  // Retry on network errors
        }

        if (!pollRes.ok) {
          console.error(`[Poll] HTTP error for video ${video.id}: ${pollRes.status}`, result)
          continue
        }

        const elapsedSec = Math.round(elapsed / 1000)
        console.log(`[Poll] Video ${video.id} status: ${result.status}, elapsed: ${elapsedSec}s`)

        if (result.status === 'succeeded') {
          const videoUrl = Array.isArray(result.output) ? (result.output as string[])[0] : result.output as string
          const uploaded = await uploadVideoToB2(video.id, videoUrl)

          setGeneratedVideos((prev) =>
            prev.map((v) =>
              v.id === video.id
                ? { ...v, videoUrl: uploaded.publicUrl, storagePath: uploaded.storageKey, status: 'completed' }
                : v
            )
          )

          await upsertVideoGeneration(video, {
            videoUrl: uploaded.publicUrl,
            storageKey: uploaded.storageKey,
            status: 'completed',
          })
          return
        } else if (result.status === 'failed' || result.status === 'canceled') {
          throw new Error((result.error as string) || 'Generation failed')
        } else if (result.status === 'starting' || result.status === 'processing') {
          // Job is still active - continue polling unless we've hit the max time
          if (elapsed >= MAX_POLL_TIME_MS) {
            throw new Error(`Video generation timed out after 10 minutes (status: ${result.status})`)
          }
          // Continue polling - job is still in progress
        } else {
          // Unknown status - keep polling but log it
          console.warn(`[Poll] Video ${video.id} unknown status: ${result.status}`)
        }
      }
    } catch (err) {
      const message = (err as Error).message
      setGeneratedVideos((prev) =>
        prev.map((v) => (v.id === video.id ? { ...v, status: 'failed', error: message } : v))
      )
      await upsertVideoGeneration(video, {
        status: 'failed',
        error: message,
        pollUrl,
        predictionId,
      })
    } finally {
      pollingIdsRef.current.delete(video.id)
      if (pollingIdsRef.current.size === 0) {
        setIsGenerating(false)
      }
    }
  }

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingOver(false)
    const files = e.dataTransfer.files
    if (files && files.length > 0) {
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue
        await addReferenceImage(file)
      }
    }
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingOver(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingOver(false)
  }

  const buildPayload = (modelId: string) => {
    const userParams = modelParams[modelId] || {}
    const schema = modelSchemas[modelId]
    const videoModel = VIDEO_MODELS.find(m => m.id === modelId)
    
    // Convert parameters to their proper types based on model definition
    const payload: Record<string, unknown> = {}
    
    // First, add ALL model parameters with their defaults
    if (videoModel) {
      for (const [key, paramDef] of Object.entries(videoModel.params)) {
        // Use user value if set, otherwise use default
        const value = userParams[key] !== undefined ? userParams[key] : paramDef.default
        
        // Convert to proper type based on model definition
        if (paramDef.type === 'int') {
          payload[key] = parseInt(String(value), 10)
        } else if (paramDef.type === 'float') {
          payload[key] = parseFloat(String(value))
        } else if (paramDef.type === 'bool') {
          payload[key] = Boolean(value)
        } else if (paramDef.type === 'enum') {
          // For enum types that should be integers (like duration), convert if numeric
          const numValue = Number(value)
          payload[key] = isNaN(numValue) ? value : numValue
        } else {
          payload[key] = value
        }
      }
    }
    
    // Also include any extra params the user may have set that aren't in our model definition
    for (const [key, value] of Object.entries(userParams)) {
      if (!(key in payload)) {
        payload[key] = value
      }
    }
    
    if (prompt.trim()) payload.prompt = prompt.trim()

    const ref = schema?.refs?.[0]
    if (ref && referenceImages.length > 0) {
      const images = referenceImages.map((r) => r.dataUrl)
      if (ref.type === 'array' || ref.maxItems) {
        payload[ref.key] = ref.maxItems ? images.slice(0, ref.maxItems) : images
      } else {
        payload[ref.key] = images[0]
      }
    }

    return payload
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
    setGeneratedVideos(prev => prev.map(v => v.id === id ? { ...v, isFavorite: !isFav } : v))

    try {
      await supabase.from('video_generations').update({ is_favorite: !isFav }).eq('id', id)
    } catch (error) {
      console.error('Favorite update error:', error)
    }
  }

  const reuseVideo = async (video: GeneratedVideo) => {
    setPrompt(video.prompt || '')
    setSelectedModels(new Set([video.modelId]))
    if (video.params) {
      setModelParams((prev) => ({ ...prev, [video.modelId]: video.params! }))
    }
    // Load start image if available
    if (video.refImageUrls && video.refImageUrls.length > 0) {
      setReferenceImages([])
      for (const url of video.refImageUrls) {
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

  const removeFromCollection = async (itemId: string) => {
    if (!openCollectionId) return
    
    try {
      const res = await fetch(`/api/collections/${openCollectionId}`)
      const data = await res.json()
      const collectionItem = data.collection.collection_items.find(
        (ci: any) => ci.generation_id === itemId && ci.generation_type === 'video'
      )
      
      if (collectionItem) {
        await fetch(`/api/collections/${openCollectionId}/items?itemId=${collectionItem.id}`, {
          method: 'DELETE',
        })
        setCollectionItems(prev => prev.filter(vid => vid.id !== itemId))
        window.dispatchEvent(new CustomEvent('collection-updated'))
      }
    } catch (error) {
      console.error('Failed to remove from collection:', error)
    }
  }

  const generateVideos = async () => {
    if (selectedModels.size === 0 || !prompt.trim()) return
    
    // Check if any selected model requires an image (I2V only models)
    const models = Array.from(selectedModels)
    const requiresImage = models.some(id => {
      const model = VIDEO_MODELS.find(m => m.id === id)
      return model && !model.supportsTextToVideo && model.supportsImageToVideo
    })
    
    if (requiresImage && referenceImages.length === 0) return
    
    setIsGenerating(true)

    let refUploads: Array<{ url: string; key: string | null }> = []
    try {
      refUploads = await uploadStartImages()
    } catch (error) {
      console.error('Start image upload error:', error)
    }

    const refUrls = refUploads.map((r) => r.url)
    const refPaths = refUploads.map((r) => r.key).filter((key): key is string => Boolean(key))

    const placeholders: GeneratedVideo[] = []
    for (const modelId of models) {
      for (let i = 0; i < batchSize; i++) {
        placeholders.push({
          id: crypto.randomUUID(),
          modelId,
          modelName: VIDEO_MODELS.find((m) => m.id === modelId)?.name || modelId,
          prompt,
          videoUrl: '',
          refImageUrls: refUrls,
          refImagePaths: refPaths,
          params: modelParams[modelId] || {},
          status: 'generating',
        })
      }
    }

    setGeneratedVideos((prev) => [...placeholders, ...prev])

    // IMMEDIATELY save all placeholders to database so they persist on refresh
    for (const placeholder of placeholders) {
      await upsertVideoGeneration(placeholder, {
        status: 'generating',
        refImageUrls: refUrls,
        refImagePaths: refPaths,
      })
    }

    for (const placeholder of placeholders) {
      try {
        const payload = buildPayload(placeholder.modelId)
        console.log(`[VideoGen] Sending to ${placeholder.modelId}:`, JSON.stringify(payload, null, 2))
        const createRes = await fetch('/api/replicate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'create',
            model: placeholder.modelId,
            input: payload,
          }),
        })

        const prediction = await createRes.json()
        if (!createRes.ok || prediction.error) {
          throw new Error(prediction.error || 'Failed to create prediction')
        }

        const pollUrl = prediction.urls?.get
        if (!pollUrl) throw new Error('No poll URL returned')

        const trackedVideo: GeneratedVideo = {
          ...placeholder,
          pollUrl,
          predictionId: prediction.id,
        }

        setGeneratedVideos((prev) =>
          prev.map((v) =>
            v.id === placeholder.id ? { ...v, pollUrl, predictionId: prediction.id } : v
          )
        )

        // Update with pollUrl so we can resume on refresh
        await upsertVideoGeneration(trackedVideo, {
          status: 'generating',
          pollUrl,
          predictionId: prediction.id,
          refImageUrls: refUrls,
          refImagePaths: refPaths,
        })

        await startVideoPolling(trackedVideo, pollUrl, prediction.id)
      } catch (error) {
        setGeneratedVideos((prev) =>
          prev.map((v) => (v.id === placeholder.id ? { ...v, status: 'failed', error: (error as Error).message } : v))
        )
        await upsertVideoGeneration(placeholder, {
          status: 'failed',
          error: (error as Error).message,
          refImageUrls: refUrls,
          refImagePaths: refPaths,
        })
      }
    }

    setIsGenerating(false)
  }

  const visibleVideos = openCollectionId
    ? collectionItems
    : showFavoritesOnly
      ? generatedVideos.filter((v) => v.isFavorite && !itemsInCollections.has(v.id))
      : generatedVideos

  const resultsTitle = openCollectionId
    ? openCollectionName
    : showFavoritesOnly
      ? 'Favorites'
      : 'Recent videos'

  return (
    <div className="min-h-screen bg-black flex flex-col md:flex-row">
      {/* Sidebar - Matching ImageGen design */}
      <aside className="fixed left-0 top-[64px] bottom-0 w-[280px] bg-[#0a0a0a] border-r border-[#222] z-50 hidden md:block">
        <div className="h-full flex flex-col overflow-visible">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-[#222]">
            <span className="text-xs text-white font-semibold uppercase tracking-wider">Select Models</span>
            <span className="text-xs text-[#888] tabular-nums">{selectedModels.size} selected</span>
          </div>

          {/* Model List */}
          <div className="flex-1 overflow-y-auto overflow-x-visible custom-scrollbar">
            {VIDEO_MODELS.map((model, index) => {
              const isSelected = selectedModels.has(model.id)
              const isExpanded = expandedModel === model.id
              return (
                <div key={model.id} className="relative group/model">
                  <div 
                    className={`flex items-center justify-between px-5 py-3 transition-all ${
                      isSelected 
                        ? 'bg-[#8fb4ff]/10' 
                        : 'hover:bg-white/[0.03]'
                    } ${index !== VIDEO_MODELS.length - 1 ? 'border-b border-[#1a1a1a]' : ''}`}
                  >
                    <button
                      onClick={() => toggleModel(model.id)}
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
                          <span className="text-[#8fb4ff] font-semibold">~{getVideoCredits(model.id, getModelCreditParams(model, modelParams))} credits</span>
                          <span className="text-[#444]">•</span>
                          <span className={model.supportsTextToVideo ? 'text-emerald-400' : 'text-[#666]'}>T2V</span>
                          <span className={model.supportsImageToVideo ? 'text-emerald-400' : 'text-[#666]'}>I2V</span>
                        </div>
                      </div>
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        if (isExpanded && settingsPopoverOpen) {
                          setExpandedModel(null)
                          setSettingsPopoverOpen(false)
                        } else {
                          openSettings(model.id)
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
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </aside>

      <main className="flex-1 md:ml-[280px] relative p-6 md:p-10 pt-20 md:pt-20">
        <section className="max-w-[1000px] mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-4 mb-6">
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`border border-dashed rounded-xl p-4 transition-all cursor-pointer flex flex-col min-h-[180px] ${
                isDraggingOver ? 'border-[#8fb4ff] bg-[#8fb4ff]/10' : 'border-[#333] hover:border-[#444] bg-[#111]'
              }`}
            >
              <div className="text-[#bbb] text-xs mb-3">Start image</div>
              <div className="flex-1 overflow-y-auto custom-scrollbar">
                {referenceImages.length > 0 ? (
                  <div className="flex gap-3 flex-wrap">
                    {referenceImages.map((img) => (
                      <div key={img.id} className="relative w-24 h-24 rounded-lg overflow-hidden border border-[#1a1a1a] group">
                        <img src={img.dataUrl} alt="" className="w-full h-full object-cover" />
                        <button
                          onClick={() => removeReferenceImage(img.id)}
                          className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity"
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
                  <div className="h-full flex items-center justify-center text-[10px] text-[#888]">
                    Click to upload or drag image
                  </div>
                )}
              </div>
              <div className="mt-3 flex gap-2">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 px-3 py-2 rounded-lg text-[11px] font-semibold bg-white/5 text-white hover:bg-white/10 border border-[#333] transition-all"
                >
                  Upload
                </button>
                <button
                  onClick={() => setLibraryOpen(true)}
                  className="flex-1 px-3 py-2 rounded-lg text-[11px] font-semibold bg-white/5 text-white hover:bg-white/10 border border-[#333] transition-all"
                >
                  From Library
                </button>
              </div>
              <input ref={fileInputRef} type="file" accept="image/*" onChange={(e) => {
                const files = e.target.files
                if (!files) return
                Array.from(files).forEach(addReferenceImage)
                e.target.value = ''
              }} className="hidden" />
            </div>
            <div className="bg-[#111] border border-[#333] rounded-xl p-4 flex flex-col">
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe what you want to see in the video..."
                className="w-full bg-transparent text-white text-base resize-none outline-none min-h-[100px] placeholder:text-[#888]"
              />
              <div className="mt-4 pt-4 border-t border-[#1a1a1a] flex flex-wrap gap-6">
                {/* Aspect Ratio - Only for T2V mode (no reference image) */}
                <div className={referenceImages.length > 0 ? 'opacity-40 pointer-events-none' : ''}>
                  <div className="text-[9px] text-[#999] uppercase tracking-wider mb-2 font-bold">
                    Aspect Ratio {referenceImages.length > 0 && <span className="text-[#666]">(uses image)</span>}
                  </div>
                  <div className="flex gap-1.5 flex-wrap">
                    {['16:9', '9:16', '1:1', '4:3', '21:9'].map(ar => (
                      <button
                        key={ar}
                        onClick={() => setAspectRatio(ar)}
                        disabled={referenceImages.length > 0}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          aspectRatio === ar
                            ? 'bg-white text-black'
                            : 'bg-[#111] text-[#bbb] hover:text-white border border-[#333]'
                        }`}
                      >
                        {ar}
                      </button>
                    ))}
                  </div>
                </div>
                {/* Quantity */}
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
          </div>

          {/* Generate Button Section */}
          {(() => {
            const totalCredits = calculateVideoCredits(Array.from(selectedModels), batchSize, modelParams)
            const requiresImage = Array.from(selectedModels).some(id => {
              const model = VIDEO_MODELS.find(m => m.id === id)
              return model && !model.supportsTextToVideo && model.supportsImageToVideo
            })
            const canGenerate = selectedModels.size > 0 && prompt.trim() && (!requiresImage || referenceImages.length > 0)
            
            return (
              <div className="flex items-center justify-between gap-6 mb-10">
                {/* Credits Display */}
                <div className="flex items-center gap-4">
                  <span className="text-xs text-[#888] uppercase tracking-wider font-medium">Estimated</span>
                  <span className="text-[#8fb4ff] font-bold text-lg tabular-nums">{totalCredits} credits</span>
                </div>
                
                {/* Generate Button */}
                {selectedModels.size === 0 ? (
                  <button
                    disabled
                    className="generate-button generate-button-disabled"
                  >
                    Select a Model
                  </button>
                ) : (
                  <button
                    onClick={generateVideos}
                    disabled={!canGenerate}
                    className="generate-button"
                  >
                    {`Generate ${selectedModels.size * batchSize} Video${selectedModels.size * batchSize > 1 ? 's' : ''}`}
                  </button>
                )}
              </div>
            )
          })()}

          <div className="flex flex-wrap items-center justify-between gap-4 mb-6 pb-4 border-b border-[#1a1a1a]">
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
              {/* Favorites Filter */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setShowFavoritesOnly(false)
                    setOpenCollectionId(null)
                    setOpenCollectionName('')
                  }}
                  className={`px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all border ${
                    !showFavoritesOnly ? 'border-[#8fb4ff]/50 text-[#8fb4ff]' : 'border-[#333] text-[#bbb]'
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
                  className={`px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all border ${
                    showFavoritesOnly ? 'border-[#8fb4ff]/50 text-[#8fb4ff]' : 'border-[#333] text-[#bbb]'
                  }`}
                >
                  Favorites
                </button>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-[#999] uppercase tracking-widest font-bold">
                <span>Grid</span>
                <input
                  type="range"
                  min={1}
                  max={4}
                  step={1}
                  value={gridColumns}
                  onChange={(e) => setGridColumns(Number(e.target.value))}
                  className="w-28 accent-[#8fb4ff] h-1 bg-[#333] rounded-full appearance-none cursor-pointer"
                />
                <span className="text-[#8fb4ff]">{gridColumns}</span>
              </div>
              <span className="text-[11px] text-[#999] uppercase tracking-widest font-bold">
                {visibleVideos.filter((v) => v.status === 'completed').length} videos
              </span>
            </div>
          </div>

          <div
            className="grid gap-6 pb-20"
            style={{ gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))` }}
          >
            {openCollectionId && isLoadingCollection ? (
              <div className="col-span-full flex items-center justify-center py-16">
                <div className="w-8 h-8 border-2 border-[#8fb4ff]/20 border-t-[#8fb4ff] rounded-full animate-spin" />
              </div>
            ) : (
              visibleVideos.map((video) => (
              <div
                key={video.id}
                draggable={video.status === 'completed' && showFavoritesOnly}
                onDragStart={(e) => {
                  if (video.status === 'completed' && showFavoritesOnly) {
                    e.dataTransfer.setData('application/x-wizardgenie-item', JSON.stringify(video))
                    e.dataTransfer.effectAllowed = 'move'
                  }
                }}
                className="relative bg-[#111] border border-[#1a1a1a] rounded-2xl overflow-hidden group"
                style={{
                  aspectRatio: videoDims[video.id]
                    ? `${videoDims[video.id].w} / ${videoDims[video.id].h}`
                    : '16 / 9',
                }}
              >
                <div className="absolute top-4 left-4 px-3 py-1 rounded-full bg-black/60 backdrop-blur text-[10px] text-[#8fb4ff] font-bold uppercase tracking-widest z-10">
                  {video.modelName}
                </div>
                {video.status === 'generating' ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/40 backdrop-blur-sm">
                    <div className="w-10 h-10 border-2 border-[#8fb4ff]/20 border-t-[#8fb4ff] rounded-full animate-spin" />
                    <span className="text-[11px] font-bold text-[#999] uppercase tracking-[0.2em]">Generating</span>
                  </div>
                ) : video.status === 'failed' ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center px-6">
                    <span className="text-[11px] text-red-400 font-semibold">Generation failed</span>
                    <span className="text-[10px] text-[#999]">{video.error}</span>
                  </div>
                ) : (
                  <>
                    <video
                      src={video.videoUrl}
                      controls
                      className="w-full h-full object-cover"
                      onLoadedMetadata={(e) => {
                        const el = e.currentTarget
                        if (el.videoWidth && el.videoHeight) {
                          setVideoDims((prev) => ({
                            ...prev,
                            [video.id]: { w: el.videoWidth, h: el.videoHeight },
                          }))
                        }
                      }}
                    />
                    
                    {/* Action buttons overlay */}
                    <div className="absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-black/80 via-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center gap-2 z-10 pointer-events-none">
                      <button
                        onClick={() => reuseVideo(video)}
                        className="w-9 h-9 rounded-full bg-black/60 backdrop-blur border border-white/10 flex items-center justify-center hover:bg-[#8fb4ff] hover:border-[#8fb4ff] hover:scale-110 active:scale-95 transition-all cursor-pointer pointer-events-auto"
                        title="Reuse"
                      >
                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <polyline points="23 4 23 10 17 10"></polyline>
                          <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
                        </svg>
                      </button>
                      <button
                        onClick={() => toggleFavorite(video.id)}
                        className={`w-9 h-9 rounded-full backdrop-blur border flex items-center justify-center hover:scale-110 active:scale-95 transition-all cursor-pointer pointer-events-auto ${
                          favorites.has(video.id)
                            ? 'bg-[#8fb4ff] border-[#8fb4ff] text-black'
                            : 'bg-black/60 border-white/10 hover:bg-[#8fb4ff] hover:border-[#8fb4ff]'
                        }`}
                        title={favorites.has(video.id) ? 'Unfavorite' : 'Favorite'}
                      >
                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill={favorites.has(video.id) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.5">
                          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                        </svg>
                      </button>
                    </div>
                  </>
                )}
              </div>
              ))
            )}

            {!openCollectionId && visibleVideos.length === 0 && [1, 2].map((i) => (
              <div
                key={`empty-${i}`}
                className="bg-[#111] rounded-2xl aspect-video flex items-center justify-center border border-[#111]"
              >
                <div className="w-12 h-[1px] bg-white/5" />
              </div>
            ))}
            {openCollectionId && !isLoadingCollection && visibleVideos.length === 0 && (
              <div className="col-span-full text-center py-20 text-[#999]">
                <p>No items in this collection yet.</p>
                <p className="text-[10px] mt-2">Drag favorites here to add them.</p>
              </div>
            )}
          </div>

          {/* Collections Manager - only show when viewing favorites */}
          {showFavoritesOnly && (
            <CollectionsManager
              onItemsInCollectionsChange={setItemsInCollections}
              onCollectionClick={(id, name) => {
                setShowFavoritesOnly(true)
                setOpenCollectionId(id)
                setOpenCollectionName(name)
              }}
              generationType="video"
            />
          )}
        </section>
      </main>

      {/* Global settings popover - Uses VIDEO_MODELS params for consistency with credit calculation */}
      {settingsPopoverOpen && expandedModel && (() => {
        const videoModel = VIDEO_MODELS.find(m => m.id === expandedModel)
        if (!videoModel) return null
        const paramEntries = Object.entries(videoModel.params)
        const currentCredits = getVideoCredits(expandedModel, getModelCreditParams(videoModel, modelParams))
        
        return (
          <div className="fixed inset-0 z-[2500] flex items-center justify-center p-6" onClick={() => { setExpandedModel(null); setSettingsPopoverOpen(false) }}>
            <div
              className="w-[360px] max-h-[70vh] bg-[#0b0f1a] border border-[#2a3350] rounded-xl p-4 shadow-[0_20px_60px_rgba(0,0,0,0.6)] space-y-4 overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-bold text-white uppercase tracking-wider">{videoModel.name} Settings</span>
                <button onClick={() => { setExpandedModel(null); setSettingsPopoverOpen(false) }} className="text-[#999] hover:text-white cursor-pointer">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
              </div>

              {/* Live Credit & Duration Display */}
              {(() => {
                const currentParams = getModelCreditParams(videoModel, modelParams)
                const videoDuration = getVideoDuration(expandedModel, currentParams)
                return (
                  <div className="bg-[#8fb4ff]/10 border border-[#8fb4ff]/30 rounded-lg px-3 py-2 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] text-[#d4d4d4] uppercase tracking-wider">Video Duration:</span>
                      <span className="text-sm font-bold text-white">{videoDuration.toFixed(1)}s</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] text-[#d4d4d4] uppercase tracking-wider">Estimated Cost:</span>
                      <span className="text-sm font-bold text-[#8fb4ff]">{currentCredits} credits</span>
                    </div>
                  </div>
                )
              })()}

              {paramEntries.length === 0 && (
                <div className="text-[11px] text-[#bbb]">No configurable settings for this model.</div>
              )}

              {paramEntries.map(([key, param]) => {
                const value = modelParams[expandedModel]?.[key] ?? param.default

                // Enum type - dropdown
                if (param.type === 'enum' && param.options) {
                  return (
                    <div key={key} className="space-y-1.5">
                      <label className="text-[9px] text-[#bbb] uppercase tracking-wider font-bold">{param.label}</label>
                      {param.description && <div className="text-[8px] text-[#999] leading-tight mb-1">{param.description}</div>}
                      <select
                        value={String(value ?? '')}
                        onChange={(e) => setModelParams((prev) => ({
                          ...prev,
                          [expandedModel]: { ...prev[expandedModel], [key]: e.target.value },
                        }))}
                        className="w-full bg-black border border-[#333] rounded-md px-2 py-1.5 text-xs text-white outline-none focus:border-[#8fb4ff] cursor-pointer"
                      >
                        {param.options.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </div>
                  )
                }

                // Boolean type - toggle button
                if (param.type === 'bool') {
                  const boolVal = Boolean(value)
                  return (
                    <div key={key} className="space-y-1.5">
                      <label className="text-[9px] text-[#bbb] uppercase tracking-wider font-bold">{param.label}</label>
                      {param.description && <div className="text-[8px] text-[#999] leading-tight mb-1">{param.description}</div>}
                      <button
                        onClick={() => setModelParams((prev) => ({
                          ...prev,
                          [expandedModel]: { ...prev[expandedModel], [key]: !boolVal },
                        }))}
                        className={`w-full py-2 rounded-md text-[11px] font-bold transition-colors cursor-pointer border relative ${
                          boolVal ? 'bg-[#8fb4ff] text-black border-[#8fb4ff]' : 'bg-[#111] text-[#bbb] border-[#333]'
                        }`}
                      >
                        <div className="absolute left-2 top-1/2 -translate-y-1/2 text-[8px] text-opacity-60">
                          {boolVal ? 'ON' : 'OFF'}
                        </div>
                        <div>{boolVal ? 'ENABLED' : 'DISABLED'}</div>
                      </button>
                    </div>
                  )
                }

                // Int/Float type - slider
                if (param.type === 'int' || param.type === 'float') {
                  const min = param.min ?? 0
                  const max = param.max ?? 100
                  const step = param.step ?? (param.type === 'float' ? 0.1 : 1)
                  return (
                    <div key={key} className="space-y-1.5">
                      <label className="text-[9px] text-[#bbb] uppercase tracking-wider font-bold">{param.label}</label>
                      {param.description && <div className="text-[8px] text-[#999] leading-tight mb-1">{param.description}</div>}
                      <div className="flex items-center gap-3">
                        <input
                          type="range"
                          min={min}
                          max={max}
                          step={step}
                          value={Number(value ?? param.default)}
                          onChange={(e) => setModelParams((prev) => ({
                            ...prev,
                            [expandedModel]: { ...prev[expandedModel], [key]: Number(e.target.value) },
                          }))}
                          className="flex-1 accent-[#8fb4ff] h-1 bg-[#333] rounded-full appearance-none cursor-pointer"
                        />
                        <span className="text-[10px] font-mono text-[#8fb4ff] w-12 text-right font-bold">
                          {String(value ?? param.default)}
                        </span>
                      </div>
                    </div>
                  )
                }

                return null
              })}
            </div>
          </div>
        )
      })()}

      {/* Library Modal */}
      {libraryOpen && (
        <div className="fixed inset-0 z-[2600] flex items-center justify-center p-6" onClick={() => setLibraryOpen(false)}>
          <div className="w-[640px] max-h-[70vh] bg-[#0b0f1a] border border-[#2a3350] rounded-xl p-4 shadow-[0_20px_60px_rgba(0,0,0,0.6)] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <span className="text-[10px] font-bold text-white uppercase tracking-wider">Your Generated Images</span>
              <button onClick={() => setLibraryOpen(false)} className="text-[#999] hover:text-white cursor-pointer">
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
              </button>
            </div>
            <div className="grid grid-cols-4 gap-3">
              {libraryImages.map((img) => (
                <button
                  key={img.id}
                  onClick={async () => {
                    await addReferenceImageFromUrl(img.url)
                    setLibraryOpen(false)
                  }}
                  className="relative group rounded-lg overflow-hidden border border-[#1a1a1a]"
                >
                  <img src={img.url} alt={img.modelName} className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-center p-2">
                    <span className="text-[9px] text-white uppercase tracking-wider">{img.modelName}</span>
                  </div>
                </button>
              ))}
              {libraryImages.length === 0 && (
                <div className="col-span-4 text-center text-[11px] text-[#bbb] py-10">
                  No generated images yet.
                </div>
              )}
            </div>
          </div>
        </div>
      )}


    </div>
  )
}

