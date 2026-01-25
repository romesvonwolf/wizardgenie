'use client'

import { useState, useEffect, useCallback } from 'react'
import { IMAGE_MODELS, MODEL_ORDER, ASPECT_RATIOS, STANDARD_ASPECTS, isAspectCompatible, calculateCost, getMaxRefImages } from '@/lib/models'

interface GeneratedImage {
  id: string
  modelKey: string
  modelName: string
  prompt: string
  aspectRatio: string
  imageUrl: string
  status: 'generating' | 'completed' | 'failed'
  error?: string
}

interface ReferenceImage {
  id: string
  file: File
  dataUrl: string
}

export default function GeneratePage() {
  // Generation state
  const [prompt, setPrompt] = useState('')
  const [selectedModels, setSelectedModels] = useState<Set<string>>(new Set(['flux-2-pro']))
  const [selectedAspect, setSelectedAspect] = useState('16:9')
  const [batchSize, setBatchSize] = useState(1)
  const [modelParams, setModelParams] = useState<Record<string, Record<string, unknown>>>({})
  const [referenceImages, setReferenceImages] = useState<ReferenceImage[]>([])
  const [expandedModels, setExpandedModels] = useState<Set<string>>(new Set())
  
  // Gallery state
  const [generatedImages, setGeneratedImages] = useState<GeneratedImage[]>([])
  const [isGenerating, setIsGenerating] = useState(false)
  const [activeGenerations, setActiveGenerations] = useState(0)
  
  // UI state
  const [searchQuery, setSearchQuery] = useState('')
  const [filterTab, setFilterTab] = useState<'all' | 'favorites'>('all')
  const [favorites, setFavorites] = useState<Set<string>>(new Set())
  const [lightboxImage, setLightboxImage] = useState<GeneratedImage | null>(null)

  // Calculate cost
  const totalCost = calculateCost(Array.from(selectedModels), batchSize)
  const maxRefImages = getMaxRefImages(Array.from(selectedModels))

  // Toggle model selection
  const toggleModel = (modelKey: string) => {
    const newSelected = new Set(selectedModels)
    if (newSelected.has(modelKey)) {
      newSelected.delete(modelKey)
    } else {
      // Check aspect ratio compatibility
      if (!isAspectCompatible(modelKey, selectedAspect)) {
        const model = IMAGE_MODELS[modelKey]
        const compatibleAspect = model.aspectRatios[0]
        if (confirm(`${model.name} doesn't support ${selectedAspect}. Switch to ${compatibleAspect}?`)) {
          setSelectedAspect(compatibleAspect)
        } else {
          return
        }
      }
      newSelected.add(modelKey)
    }
    setSelectedModels(newSelected)
  }

  // Toggle model parameters panel
  const toggleModelExpanded = (modelKey: string) => {
    const newExpanded = new Set(expandedModels)
    if (newExpanded.has(modelKey)) {
      newExpanded.delete(modelKey)
    } else {
      newExpanded.add(modelKey)
    }
    setExpandedModels(newExpanded)
  }

  // Update model parameter
  const updateModelParam = (modelKey: string, paramKey: string, value: unknown) => {
    setModelParams(prev => ({
      ...prev,
      [modelKey]: {
        ...(prev[modelKey] || {}),
        [paramKey]: value
      }
    }))
  }

  // Handle reference image upload
  const handleRefImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files) return

    for (const file of Array.from(files)) {
      if (referenceImages.length >= maxRefImages && maxRefImages > 0) break
      
      const dataUrl = await readFileAsDataUrl(file)
      const resizedDataUrl = await resizeImage(dataUrl, 768, 200)
      
      setReferenceImages(prev => [...prev, {
        id: crypto.randomUUID(),
        file,
        dataUrl: resizedDataUrl
      }])
    }
    
    e.target.value = ''
  }

  // Remove reference image
  const removeRefImage = (id: string) => {
    setReferenceImages(prev => prev.filter(img => img.id !== id))
  }

  // Read file as data URL
  const readFileAsDataUrl = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = reject
      reader.readAsDataURL(file)
    })
  }

  // Resize image for upload
  const resizeImage = (dataUrl: string, maxDim: number, maxSizeKB: number): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        let { width, height } = img
        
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
        
        let quality = 0.85
        let result = canvas.toDataURL('image/jpeg', quality)
        
        while (result.length > maxSizeKB * 1024 && quality > 0.3) {
          quality -= 0.1
          result = canvas.toDataURL('image/jpeg', quality)
        }
        
        resolve(result)
      }
      img.src = dataUrl
    })
  }

  // Generate images
  const generateImages = async () => {
    if (!prompt.trim() || selectedModels.size === 0) return
    
    setIsGenerating(true)
    const modelsToGenerate = Array.from(selectedModels)
    
    // Create placeholders for all generations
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
          status: 'generating'
        }
        placeholders.push(placeholder)
      }
    }
    
    setGeneratedImages(prev => [...placeholders, ...prev])
    
    // Process generations with concurrency limit
    const MAX_CONCURRENT = 3
    const DELAY_MS = 500
    let completed = 0
    
    const processGeneration = async (placeholder: GeneratedImage) => {
      try {
        const model = IMAGE_MODELS[placeholder.modelKey]
        const params = modelParams[placeholder.modelKey] || {}
        const payload = model.buildPayload(placeholder.prompt, placeholder.aspectRatio, params)
        
        // Add reference images if applicable
        if (referenceImages.length > 0 && model.refImages) {
          const refData = referenceImages.slice(0, model.refImages.max).map(r => r.dataUrl)
          if (model.refImages.format === 'single') {
            (payload as Record<string, unknown>)[model.refImages.param] = refData[0]
          } else {
            (payload as Record<string, unknown>)[model.refImages.param] = refData
          }
        }
        
        // Create prediction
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
        
        if (!createRes.ok || prediction.error) {
          throw new Error(prediction.error || 'Failed to create prediction')
        }
        
        // Poll for completion
        const pollUrl = prediction.urls?.get
        if (!pollUrl) throw new Error('No poll URL returned')
        
        let attempts = 0
        const maxAttempts = 120
        
        while (attempts < maxAttempts) {
          await new Promise(r => setTimeout(r, 1000))
          
          const pollRes = await fetch('/api/replicate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'poll',
              pollUrl
            })
          })
          
          const result = await pollRes.json()
          
          if (result.status === 'succeeded') {
            const imageUrl = Array.isArray(result.output) ? result.output[0] : result.output
            
            setGeneratedImages(prev => prev.map(img => 
              img.id === placeholder.id 
                ? { ...img, imageUrl, status: 'completed' as const }
                : img
            ))
            
            return
          } else if (result.status === 'failed' || result.status === 'canceled') {
            throw new Error(result.error || 'Generation failed')
          }
          
          attempts++
        }
        
        throw new Error('Generation timed out')
        
      } catch (error) {
        console.error('Generation error:', error)
        setGeneratedImages(prev => prev.map(img => 
          img.id === placeholder.id 
            ? { ...img, status: 'failed' as const, error: (error as Error).message }
            : img
        ))
      } finally {
        completed++
        setActiveGenerations(prev => Math.max(0, prev - 1))
        if (completed >= placeholders.length) {
          setIsGenerating(false)
        }
      }
    }
    
    // Start generations with staggering
    for (let i = 0; i < placeholders.length; i++) {
      while (activeGenerations >= MAX_CONCURRENT) {
        await new Promise(r => setTimeout(r, 100))
      }
      setActiveGenerations(prev => prev + 1)
      processGeneration(placeholders[i])
      if (i < placeholders.length - 1) {
        await new Promise(r => setTimeout(r, DELAY_MS))
      }
    }
  }

  // Toggle favorite
  const toggleFavorite = (id: string) => {
    setFavorites(prev => {
      const newFavorites = new Set(prev)
      if (newFavorites.has(id)) {
        newFavorites.delete(id)
      } else {
        newFavorites.add(id)
      }
      return newFavorites
    })
  }

  // Delete image
  const deleteImage = (id: string) => {
    setGeneratedImages(prev => prev.filter(img => img.id !== id))
  }

  // Download image
  const downloadImage = async (image: GeneratedImage) => {
    try {
      const response = await fetch(image.imageUrl)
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

  // Filter images
  const filteredImages = generatedImages.filter(img => {
    if (filterTab === 'favorites' && !favorites.has(img.id)) return false
    if (searchQuery && !img.prompt.toLowerCase().includes(searchQuery.toLowerCase()) && 
        !img.modelName.toLowerCase().includes(searchQuery.toLowerCase())) return false
    return true
  })

  return (
    <div className="flex h-[calc(100vh-64px)]">
      {/* Sidebar */}
      <aside className="w-[340px] bg-[#0a0a0a] border-r border-gray-900 flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {/* Prompt */}
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-gray-500 mb-2">
              Prompt
            </label>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe the image you want to generate..."
              className="w-full bg-black border border-gray-800 rounded-lg p-3 text-white text-sm resize-none focus:outline-none focus:border-[#ffab00] min-h-[100px]"
            />
          </div>

          {/* Reference Images */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-[10px] uppercase tracking-wider text-gray-500">
                Reference Images {maxRefImages > 0 && `(max ${maxRefImages})`}
              </label>
              <span className="text-xs text-gray-600">{referenceImages.length}/{maxRefImages || '∞'}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {referenceImages.map(img => (
                <div key={img.id} className="relative w-16 h-16 rounded-lg overflow-hidden group">
                  <img src={img.dataUrl} alt="" className="w-full h-full object-cover" />
                  <button
                    onClick={() => removeRefImage(img.id)}
                    className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity"
                  >
                    ×
                  </button>
                </div>
              ))}
              {(maxRefImages === 0 || referenceImages.length < maxRefImages) && (
                <label className="w-16 h-16 border border-dashed border-gray-700 rounded-lg flex items-center justify-center cursor-pointer hover:border-gray-500 transition-colors">
                  <span className="text-2xl text-gray-600">+</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleRefImageUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          {/* Models */}
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-gray-500 mb-2">
              Models
            </label>
            <div className="space-y-2">
              {MODEL_ORDER.map(modelKey => {
                const model = IMAGE_MODELS[modelKey]
                const isSelected = selectedModels.has(modelKey)
                const isExpanded = expandedModels.has(modelKey)
                const isCompatible = isAspectCompatible(modelKey, selectedAspect)
                
                return (
                  <div
                    key={modelKey}
                    className={`border rounded-lg transition-all ${
                      isSelected 
                        ? 'border-[#ffab00] bg-[#ffab00]/5' 
                        : 'border-gray-800 hover:border-gray-700'
                    } ${!isCompatible ? 'opacity-50' : ''}`}
                  >
                    <div className="flex items-center p-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleModel(modelKey)}
                        className="w-4 h-4 rounded border-gray-600 bg-transparent text-[#ffab00] focus:ring-[#ffab00] focus:ring-offset-0"
                      />
                      <div className="ml-3 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-white font-medium">{model.name}</span>
                          <span className="text-xs text-green-500">${model.cost.toFixed(2)}</span>
                        </div>
                        <div className="text-xs text-gray-600">
                          {model.family} • {model.refImages?.max || 0} refs
                        </div>
                      </div>
                      {isSelected && Object.keys(model.params).length > 0 && (
                        <button
                          onClick={() => toggleModelExpanded(modelKey)}
                          className="text-gray-500 hover:text-white transition-colors"
                        >
                          {isExpanded ? '▲' : '▼'}
                        </button>
                      )}
                    </div>
                    
                    {/* Model Parameters */}
                    {isSelected && isExpanded && Object.keys(model.params).length > 0 && (
                      <div className="px-3 pb-3 pt-0 border-t border-gray-800 space-y-3">
                        {Object.entries(model.params).map(([paramKey, param]) => (
                          <div key={paramKey}>
                            <label className="block text-xs text-gray-500 mb-1">{param.label}</label>
                            {param.type === 'bool' ? (
                              <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={(modelParams[modelKey]?.[paramKey] as boolean) ?? param.default}
                                  onChange={(e) => updateModelParam(modelKey, paramKey, e.target.checked)}
                                  className="w-4 h-4 rounded border-gray-600 bg-transparent"
                                />
                                <span className="text-xs text-gray-400">Enabled</span>
                              </label>
                            ) : param.type === 'enum' ? (
                              <select
                                value={(modelParams[modelKey]?.[paramKey] as string) ?? param.default}
                                onChange={(e) => updateModelParam(modelKey, paramKey, e.target.value)}
                                className="w-full bg-black border border-gray-800 rounded px-2 py-1 text-sm text-white"
                              >
                                {param.options?.map(opt => (
                                  <option key={opt} value={opt}>{opt}</option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="number"
                                value={(modelParams[modelKey]?.[paramKey] as number) ?? param.default}
                                onChange={(e) => updateModelParam(modelKey, paramKey, Number(e.target.value))}
                                min={param.min}
                                max={param.max}
                                step={param.step || 1}
                                className="w-full bg-black border border-gray-800 rounded px-2 py-1 text-sm text-white"
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Aspect Ratio */}
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-gray-500 mb-2">
              Aspect Ratio
            </label>
            <div className="flex flex-wrap gap-2">
              {Object.entries(ASPECT_RATIOS).map(([ratio, info]) => {
                const isCompatibleWithSelected = Array.from(selectedModels).every(m => 
                  isAspectCompatible(m, ratio)
                )
                return (
                  <button
                    key={ratio}
                    onClick={() => setSelectedAspect(ratio)}
                    disabled={!isCompatibleWithSelected && selectedModels.size > 0}
                    className={`px-3 py-1.5 rounded text-sm transition-all ${
                      selectedAspect === ratio
                        ? 'bg-white text-black'
                        : isCompatibleWithSelected || selectedModels.size === 0
                        ? 'bg-transparent border border-gray-800 text-gray-400 hover:border-gray-600'
                        : 'bg-transparent border border-gray-900 text-gray-700 cursor-not-allowed'
                    }`}
                  >
                    {ratio}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Batch Size */}
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-gray-500 mb-2">
              Images per Model
            </label>
            <div className="flex gap-2">
              {[1, 2, 3, 4].map(size => (
                <button
                  key={size}
                  onClick={() => setBatchSize(size)}
                  className={`flex-1 py-2 rounded text-sm font-medium transition-all ${
                    batchSize === size
                      ? 'bg-white text-black'
                      : 'bg-transparent border border-gray-800 text-gray-400 hover:border-gray-600'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Generate Button */}
        <div className="p-4 border-t border-gray-900">
          <button
            onClick={generateImages}
            disabled={!prompt.trim() || selectedModels.size === 0 || isGenerating}
            className={`w-full py-4 rounded-xl font-semibold text-base transition-all flex items-center justify-center gap-2 ${
              isGenerating
                ? 'bg-[#ffab00]/20 text-[#ffab00] cursor-wait'
                : 'bg-white text-black hover:opacity-90'
            } disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            {isGenerating ? (
              <>
                <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                Generating...
              </>
            ) : (
              `Generate (${selectedModels.size * batchSize} images)`
            )}
          </button>
          <div className="text-center mt-2 text-sm text-[#ffab00]">
            Estimated: ${totalCost.toFixed(2)}
          </div>
        </div>
      </aside>

      {/* Main Gallery Area */}
      <main className="flex-1 flex flex-col overflow-hidden bg-black">
        {/* Gallery Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-900">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setFilterTab('all')}
              className={`text-sm font-medium transition-colors ${
                filterTab === 'all' ? 'text-white' : 'text-gray-500 hover:text-gray-300'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setFilterTab('favorites')}
              className={`text-sm font-medium transition-colors ${
                filterTab === 'favorites' ? 'text-white' : 'text-gray-500 hover:text-gray-300'
              }`}
            >
              Favorites
            </button>
          </div>
          
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search prompts..."
            className="bg-transparent border border-gray-800 rounded-full px-4 py-1.5 text-sm text-white placeholder:text-gray-600 focus:outline-none focus:border-gray-600 w-64"
          />
        </div>

        {/* Gallery Grid */}
        <div className="flex-1 overflow-y-auto p-6">
          {filteredImages.length === 0 ? (
            <div className="flex items-center justify-center h-full text-gray-600">
              {generatedImages.length === 0 
                ? 'Enter a prompt and select models to generate images'
                : 'No images match your search'}
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5">
              {filteredImages.map(image => (
                <div
                  key={image.id}
                  className="group relative bg-[#0a0a0a] rounded-xl overflow-hidden"
                  style={{ aspectRatio: image.aspectRatio.replace(':', '/') }}
                >
                  {image.status === 'generating' ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-gray-900 to-gray-800">
                      <svg className="animate-spin h-8 w-8 text-[#ffab00]" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                      <span className="text-sm text-gray-400">{image.modelName}</span>
                    </div>
                  ) : image.status === 'failed' ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-red-500/10">
                      <span className="text-2xl">❌</span>
                      <span className="text-sm text-red-400">Failed</span>
                      <button
                        onClick={() => deleteImage(image.id)}
                        className="text-xs text-gray-500 hover:text-white"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <>
                      <img
                        src={image.imageUrl}
                        alt={image.prompt}
                        className="w-full h-full object-cover cursor-pointer transition-transform duration-500 group-hover:scale-105"
                        onClick={() => setLightboxImage(image)}
                      />
                      
                      {/* Overlay */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-4">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs bg-white/10 backdrop-blur px-2 py-1 rounded">
                            {image.modelName}
                          </span>
                          <div className="flex gap-2">
                            <button
                              onClick={() => toggleFavorite(image.id)}
                              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                                favorites.has(image.id) 
                                  ? 'bg-[#ffc832] text-black' 
                                  : 'bg-white/10 backdrop-blur text-white hover:bg-white/20'
                              }`}
                            >
                              ⭐
                            </button>
                            <button
                              onClick={() => downloadImage(image)}
                              className="w-8 h-8 rounded-full bg-white/10 backdrop-blur flex items-center justify-center text-white hover:bg-white/20"
                            >
                              📥
                            </button>
                            <button
                              onClick={() => deleteImage(image.id)}
                              className="w-8 h-8 rounded-full bg-white/10 backdrop-blur flex items-center justify-center text-white hover:bg-red-500/50"
                            >
                              🗑️
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-gray-300 line-clamp-2">{image.prompt}</p>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-8"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="max-w-4xl max-h-full flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightboxImage.imageUrl}
              alt={lightboxImage.prompt}
              className="max-h-[70vh] object-contain rounded-lg"
            />
            <div className="mt-4 text-center">
              <span className="text-sm text-gray-400">{lightboxImage.modelName} • {lightboxImage.aspectRatio}</span>
              <p className="text-white mt-2 max-w-2xl mx-auto">{lightboxImage.prompt}</p>
              <div className="flex justify-center gap-3 mt-4">
                <button
                  onClick={() => {
                    setPrompt(lightboxImage.prompt)
                    setLightboxImage(null)
                  }}
                  className="px-4 py-2 bg-white text-black rounded-full text-sm font-medium hover:opacity-90"
                >
                  Use This Prompt
                </button>
                <button
                  onClick={() => navigator.clipboard.writeText(lightboxImage.prompt)}
                  className="px-4 py-2 border border-gray-700 text-white rounded-full text-sm hover:border-gray-500"
                >
                  Copy Prompt
                </button>
                <button
                  onClick={() => downloadImage(lightboxImage)}
                  className="px-4 py-2 border border-gray-700 text-white rounded-full text-sm hover:border-gray-500"
                >
                  Download
                </button>
              </div>
            </div>
          </div>
          <button
            onClick={() => setLightboxImage(null)}
            className="absolute top-6 right-6 text-3xl text-gray-500 hover:text-white"
          >
            ×
          </button>
        </div>
      )}
    </div>
  )
}
