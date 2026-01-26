'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { VIDEO_MODELS } from '@/lib/video-models'
import { createClient } from '@/lib/supabase/client'
import debounce from 'lodash/debounce'
import CollectionsManager from '@/components/CollectionsManager'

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
        .select('id, image_url, model_name')
        .order('created_at', { ascending: false })
        .limit(24)
      if (data) {
        setLibraryImages(data.map((g: any) => ({
          id: g.id,
          url: g.image_url,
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

        const pending = loaded.filter((v: GeneratedVideo) => v.status === 'generating' && v.pollUrl)
        if (pending.length > 0) {
          setIsGenerating(true)
          pending.forEach((generation: GeneratedVideo) => {
            startVideoPolling(generation, generation.pollUrl!, generation.predictionId)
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
          const items = generatedVideos.filter(vid => itemIds.includes(vid.id))
          setCollectionItems(items)
        }
      } catch (error) {
        console.error('Failed to load collection:', error)
      }
      setIsLoadingCollection(false)
    }
    loadCollection()
  }, [openCollectionId, generatedVideos])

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
      if (next.size > 1) next.delete(modelId)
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

    let attempts = 0
    const maxAttempts = 120

    try {
      while (attempts < maxAttempts) {
        await new Promise((r) => setTimeout(r, 1000))
        const pollRes = await fetch('/api/replicate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'poll', pollUrl }),
        })
        const result = await pollRes.json()
        if (result.status === 'succeeded') {
          const videoUrl = Array.isArray(result.output) ? result.output[0] : result.output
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
          throw new Error(result.error || 'Generation failed')
        }
        attempts++
      }

      throw new Error('Generation timed out')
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
    const params = modelParams[modelId] || {}
    const schema = modelSchemas[modelId]
    const payload: Record<string, unknown> = { ...params }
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
    if (selectedModels.size === 0 || referenceImages.length === 0) return
    setIsGenerating(true)
    const models = Array.from(selectedModels)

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

    for (const placeholder of placeholders) {
      try {
        const payload = buildPayload(placeholder.modelId)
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

  return (
    <div className="min-h-screen bg-black flex flex-col md:flex-row overflow-x-hidden">
      {/* Sidebar */}
      <aside className="fixed left-0 top-[52px] bottom-0 w-[280px] bg-black/50 backdrop-blur-xl border-r border-[#1a1a1a] z-50 hidden md:block">
        <div className="h-full flex flex-col p-5 overflow-visible">
          <div className="flex items-center justify-between mb-6">
            <span className="text-[10px] text-[#555] uppercase tracking-[0.2em] font-bold">Select Models</span>
            <span className="text-[10px] text-[#444]">{selectedModels.size} selected</span>
          </div>
          <div className="flex-1 overflow-y-auto overflow-x-visible custom-scrollbar pr-2 space-y-2">
            {VIDEO_MODELS.map((model) => {
              const isSelected = selectedModels.has(model.id)
              const isExpanded = expandedModel === model.id
              return (
                <div key={model.id} className="relative group/model">
                  <div className={`flex items-center justify-between p-2 rounded-lg transition-all border ${
                    isSelected ? 'bg-[#0f1626] border-[#8fb4ff]/30 ring-1 ring-[#8fb4ff]/20' : 'bg-transparent border-transparent hover:bg-white/5'
                  }`}>
                    <button
                      onClick={() => toggleModel(model.id)}
                      className="flex-1 flex items-center gap-3 cursor-pointer text-left overflow-hidden"
                    >
                      <div className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                        isSelected ? 'bg-[#8fb4ff] border-[#8fb4ff]' : 'border-[#333] group-hover/model:border-[#555]'
                      }`}>
                        {isSelected && (
                          <svg className="w-3 h-3 text-black" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4">
                            <polyline points="20 6 9 17 4 12"></polyline>
                          </svg>
                        )}
                      </div>
                      <div className="flex flex-col overflow-hidden">
                        <span className={`text-[13px] font-medium truncate ${isSelected ? 'text-white' : 'text-[#888]'}`}>
                          {model.name}
                        </span>
                        <div className="flex items-center gap-2 text-[9px] text-[#444]">
                          <span>{model.family}</span>
                          <span>•</span>
                          <span className="text-[#8fb4ff]/70 font-bold">{model.cost ? `$${model.cost}` : 'TBD'}</span>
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
                      className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                        isExpanded ? 'bg-[#8fb4ff] text-black' : 'text-[#555] hover:text-white hover:bg-white/10'
                      }`}
                      title="Settings"
                    >
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"></path>
                        <circle cx="12" cy="12" r="3"></circle>
                      </svg>
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </aside>

      <main className="flex-1 md:ml-[280px] relative z-10 p-6 md:p-10 pt-20 md:pt-20">
        <section className="max-w-[1000px] mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-4 mb-6">
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`border border-dashed rounded-xl p-4 transition-all cursor-pointer flex flex-col min-h-[180px] ${
                isDraggingOver ? 'border-[#8fb4ff] bg-[#8fb4ff]/10' : 'border-[#222] hover:border-[#444] bg-[#0a0a0a]'
              }`}
            >
              <div className="text-[#666] text-xs mb-3">Start image</div>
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
                  <div className="h-full flex items-center justify-center text-[10px] text-[#444]">
                    Click to upload or drag image
                  </div>
                )}
              </div>
              <div className="mt-3 flex gap-2">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 px-3 py-2 rounded-lg text-[11px] font-semibold bg-white/5 text-white hover:bg-white/10 border border-[#222] transition-all"
                >
                  Upload
                </button>
                <button
                  onClick={() => setLibraryOpen(true)}
                  className="flex-1 px-3 py-2 rounded-lg text-[11px] font-semibold bg-white/5 text-white hover:bg-white/10 border border-[#222] transition-all"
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
            <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-4 flex flex-col">
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe what you want the image to do..."
                className="w-full bg-transparent text-white text-base resize-none outline-none min-h-[100px] placeholder:text-[#444]"
              />
              <div className="mt-4 pt-4 border-t border-[#1a1a1a]">
                <div className="text-[9px] text-[#555] uppercase tracking-wider mb-2 font-bold">Quantity</div>
                <div className="flex gap-1.5">
                  {[1, 2, 3, 4].map(n => (
                    <button
                      key={n}
                      onClick={() => setBatchSize(n)}
                      className={`w-9 h-9 rounded-lg text-sm font-bold transition-all cursor-pointer ${
                        batchSize === n
                          ? 'bg-white text-black'
                          : 'bg-[#111] text-[#666] hover:text-white border border-[#222]'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end mb-10">
            <button
              onClick={generateVideos}
              disabled={selectedModels.size === 0 || referenceImages.length === 0}
              className="px-10 py-3 rounded-xl text-sm font-bold bg-white text-black hover:scale-[1.02] transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isGenerating ? `Queue ${selectedModels.size * batchSize} Video${selectedModels.size * batchSize > 1 ? 's' : ''}` : `Generate ${selectedModels.size * batchSize} Video${selectedModels.size * batchSize > 1 ? 's' : ''}`}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 mb-6 pb-4 border-b border-[#1a1a1a]">
            <h2 className="text-xl font-medium text-white tracking-tight">Recent videos</h2>
            <div className="flex items-center gap-6">
              {/* Favorites Filter */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowFavoritesOnly(false)}
                  className={`px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all border ${
                    !showFavoritesOnly ? 'border-[#8fb4ff]/50 text-[#8fb4ff]' : 'border-[#222] text-[#666]'
                  }`}
                >
                  All
                </button>
                <button
                  onClick={() => setShowFavoritesOnly(true)}
                  className={`px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all border ${
                    showFavoritesOnly ? 'border-[#8fb4ff]/50 text-[#8fb4ff]' : 'border-[#222] text-[#666]'
                  }`}
                >
                  Favorites
                </button>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-[#555] uppercase tracking-widest font-bold">
                <span>Grid</span>
                <input
                  type="range"
                  min={1}
                  max={4}
                  step={1}
                  value={gridColumns}
                  onChange={(e) => setGridColumns(Number(e.target.value))}
                  className="w-28 accent-[#8fb4ff] h-1 bg-[#222] rounded-full appearance-none cursor-pointer"
                />
                <span className="text-[#8fb4ff]">{gridColumns}</span>
              </div>
              <span className="text-[11px] text-[#555] uppercase tracking-widest font-bold">
                {(showFavoritesOnly ? generatedVideos.filter((v) => v.isFavorite) : generatedVideos).filter((v) => v.status === 'completed').length} videos
              </span>
            </div>
          </div>

          <div
            className="grid gap-6 pb-20"
            style={{ gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))` }}
          >
            {(showFavoritesOnly 
              ? generatedVideos.filter((v) => v.isFavorite && !itemsInCollections.has(v.id))
              : generatedVideos
            ).map((video) => (
              <div
                key={video.id}
                draggable={video.status === 'completed' && showFavoritesOnly}
                onDragStart={(e) => {
                  if (video.status === 'completed' && showFavoritesOnly) {
                    e.dataTransfer.setData('application/x-wizardgenie-item', JSON.stringify(video))
                    e.dataTransfer.effectAllowed = 'move'
                  }
                }}
                className="relative bg-[#0a0a0a] border border-[#1a1a1a] rounded-2xl overflow-hidden group"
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
                    <span className="text-[11px] font-bold text-[#555] uppercase tracking-[0.2em]">Generating</span>
                  </div>
                ) : video.status === 'failed' ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center px-6">
                    <span className="text-[11px] text-red-400 font-semibold">Generation failed</span>
                    <span className="text-[10px] text-[#555]">{video.error}</span>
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
            ))}

            {generatedVideos.length === 0 && [1, 2].map((i) => (
              <div
                key={`empty-${i}`}
                className="bg-[#0a0a0a] rounded-2xl aspect-video flex items-center justify-center border border-[#111]"
              >
                <div className="w-12 h-[1px] bg-white/5" />
              </div>
            ))}
          </div>

          {/* Collections Manager - only show when viewing favorites */}
          {showFavoritesOnly && (
            <CollectionsManager
              onItemsInCollectionsChange={setItemsInCollections}
              onCollectionClick={(id, name) => {
                setOpenCollectionId(id)
                setOpenCollectionName(name)
              }}
              generationType="video"
            />
          )}
        </section>
      </main>

      {/* Global settings popover */}
      {settingsPopoverOpen && expandedModel && (() => {
        const schema = modelSchemas[expandedModel]
        if (!schema) return null
        const inputs = (schema.inputs || []).filter((i) => !['prompt'].includes(i.key))
          .filter((i) => !/(image|images|input_image|image_input|last_image|end_image|start_image)/i.test(i.key))
        return (
          <div className="fixed inset-0 z-[2500] flex items-center justify-center p-6" onClick={() => { setExpandedModel(null); setSettingsPopoverOpen(false) }}>
            <div
              className="w-[360px] max-h-[70vh] bg-[#0b0f1a] border border-[#2a3350] rounded-xl p-4 shadow-[0_20px_60px_rgba(0,0,0,0.6)] space-y-4 overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-bold text-white uppercase tracking-wider">Model Settings</span>
                <button onClick={() => { setExpandedModel(null); setSettingsPopoverOpen(false) }} className="text-[#555] hover:text-white cursor-pointer">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
              </div>

              {/* Video Duration Calculator */}
              {calculateVideoDuration() && (
                <div className="bg-[#8fb4ff]/10 border border-[#8fb4ff]/30 rounded-lg px-3 py-2 flex items-center justify-between">
                  <span className="text-[9px] text-[#888] uppercase tracking-wider">Video Length:</span>
                  <span className="text-sm font-bold text-[#8fb4ff]">{calculateVideoDuration()}</span>
                </div>
              )}

              {!schema && (
                <div className="text-[11px] text-[#666]">Loading settings…</div>
              )}

              {schema && inputs.length === 0 && (
                <div className="text-[11px] text-[#666]">No configurable settings found.</div>
              )}

              {inputs.map((input) => {
                // Filter out LoRA-related settings
                if (input.key.toLowerCase().includes('lora')) {
                  return null
                }

                const value = modelParams[expandedModel]?.[input.key] ?? input.default
                const tooltip = getParamTooltip(input.key)
                
                if (input.enum) {
                  return (
                    <div key={input.key} className="space-y-1.5">
                      <label className="text-[9px] text-[#666] uppercase tracking-wider font-bold">{input.title}</label>
                      {tooltip && <div className="text-[8px] text-[#555] leading-tight mb-1">{tooltip}</div>}
                      <select
                        value={String(value ?? '')}
                        onChange={(e) => setModelParams((prev) => ({
                          ...prev,
                          [expandedModel]: { ...prev[expandedModel], [input.key]: e.target.value },
                        }))}
                        className="w-full bg-black border border-[#222] rounded-md px-2 py-1.5 text-xs text-white outline-none focus:border-[#8fb4ff] cursor-pointer"
                      >
                        {input.enum.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </div>
                  )
                }

                if (input.type === 'boolean') {
                  const boolVal = Boolean(value)
                  return (
                    <div key={input.key} className="space-y-1.5">
                      <label className="text-[9px] text-[#666] uppercase tracking-wider font-bold">{input.title}</label>
                      {tooltip && <div className="text-[8px] text-[#555] leading-tight mb-1">{tooltip}</div>}
                      <button
                        onClick={() => setModelParams((prev) => ({
                          ...prev,
                          [expandedModel]: { ...prev[expandedModel], [input.key]: !boolVal },
                        }))}
                        className={`w-full py-2 rounded-md text-[11px] font-bold transition-colors cursor-pointer border relative ${
                          boolVal ? 'bg-[#8fb4ff] text-black border-[#8fb4ff]' : 'bg-[#111] text-[#666] border-[#222]'
                        }`}
                      >
                        <div className="absolute left-2 top-1/2 -translate-y-1/2 text-[8px] text-opacity-60">
                          {boolVal ? 'ON' : 'OFF'}
                        </div>
                        <div>{boolVal ? 'ENABLED' : 'DISABLED'}</div>
                      </button>
                      <div className="text-[8px] text-[#555] text-center">
                        {boolVal ? '✓ Currently active' : '○ Currently inactive'}
                      </div>
                    </div>
                  )
                }

                if (input.type === 'number' || input.type === 'integer') {
                  const min = input.minimum ?? 0
                  const max = input.maximum ?? 100
                  return (
                    <div key={input.key} className="space-y-1.5">
                      <label className="text-[9px] text-[#666] uppercase tracking-wider font-bold">{input.title}</label>
                      {tooltip && <div className="text-[8px] text-[#555] leading-tight mb-1">{tooltip}</div>}
                      <div className="flex items-center gap-3">
                        <input
                          type="range"
                          min={min}
                          max={max}
                          value={Number(value ?? min)}
                          onChange={(e) => setModelParams((prev) => ({
                            ...prev,
                            [expandedModel]: { ...prev[expandedModel], [input.key]: Number(e.target.value) },
                          }))}
                          className="flex-1 accent-[#8fb4ff] h-1 bg-[#222] rounded-full appearance-none cursor-pointer"
                        />
                        <span className="text-[10px] font-mono text-[#8fb4ff] w-8 text-right font-bold">
                          {String(value ?? min)}
                        </span>
                      </div>
                    </div>
                  )
                }

                return (
                  <div key={input.key} className="space-y-1.5">
                    <label className="text-[9px] text-[#666] uppercase tracking-wider font-bold">{input.title}</label>
                    {tooltip && <div className="text-[8px] text-[#555] leading-tight mb-1">{tooltip}</div>}
                    <input
                      type="text"
                      value={String(value ?? '')}
                      onChange={(e) => setModelParams((prev) => ({
                        ...prev,
                        [expandedModel]: { ...prev[expandedModel], [input.key]: e.target.value },
                      }))}
                      className="w-full bg-black border border-[#222] rounded-md px-2 py-1.5 text-xs text-white outline-none focus:border-[#8fb4ff]"
                    />
                  </div>
                )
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
              <button onClick={() => setLibraryOpen(false)} className="text-[#555] hover:text-white cursor-pointer">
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
                <div className="col-span-4 text-center text-[11px] text-[#666] py-10">
                  No generated images yet.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Collection Viewer Modal */}
      {openCollectionId && (
        <div className="fixed inset-0 z-[3500] bg-black/90 backdrop-blur-sm" onClick={() => setOpenCollectionId(null)}>
          <div
            className="absolute inset-8 bg-[#0a0a0a] border border-[#1a1a1a] rounded-2xl p-8 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-8 pb-4 border-b border-[#1a1a1a]">
              <h2 className="text-2xl font-bold text-white">{openCollectionName}</h2>
              <button
                onClick={() => setOpenCollectionId(null)}
                className="text-[#555] hover:text-white transition-colors cursor-pointer"
              >
                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>

            {isLoadingCollection ? (
              <div className="flex items-center justify-center py-20">
                <div className="w-8 h-8 border-2 border-[#8fb4ff]/20 border-t-[#8fb4ff] rounded-full animate-spin" />
              </div>
            ) : collectionItems.length === 0 ? (
              <div className="text-center py-20 text-[#555]">
                <p>No videos in this collection yet.</p>
                <p className="text-[10px] mt-2">Drag favorites here to add them.</p>
              </div>
            ) : (
                <div
                  className="grid gap-6"
                  style={{ gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))` }}
                >
                  {collectionItems.map((video) => (
                    <div
                      key={video.id}
                      className="relative bg-[#0a0a0a] border border-[#1a1a1a] rounded-2xl overflow-hidden group"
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
                        <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-sm">
                          <div className="w-12 h-12 border-2 border-[#8fb4ff]/20 border-t-[#8fb4ff] rounded-full animate-spin" />
                        </div>
                      ) : video.status === 'failed' ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-red-500/10 border border-red-500/20">
                          <div className="text-center p-4">
                            <p className="text-sm text-red-400 mb-2">Generation failed</p>
                            {video.error && <p className="text-[10px] text-red-400/60">{video.error}</p>}
                          </div>
                        </div>
                      ) : (
                        <>
                          <video
                            src={video.videoUrl}
                            controls
                            className="w-full h-full object-contain bg-black"
                            onLoadedMetadata={(e) => {
                              const videoEl = e.currentTarget
                              setVideoDims((prev) => ({
                                ...prev,
                                [video.id]: { w: videoEl.videoWidth, h: videoEl.videoHeight },
                              }))
                            }}
                          />

                          <div className="absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-black/80 via-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center gap-2 pointer-events-none">
                            <button
                              onClick={() => removeFromCollection(video.id)}
                              className="rounded-full bg-black/60 backdrop-blur-xl border border-white/10 p-2 text-white hover:bg-red-500/60 transition-all cursor-pointer pointer-events-auto"
                              title="Remove from collection"
                            >
                              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <line x1="18" y1="6" x2="6" y2="18"></line>
                                <line x1="6" y1="6" x2="18" y2="18"></line>
                              </svg>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
      )}
    </div>
  )
}

