'use client'

import { useState, useRef } from 'react'
import { IMAGE_MODELS, MODEL_ORDER, ASPECT_RATIOS, isAspectCompatible, calculateCost, getMaxRefImages } from '@/lib/models'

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
  
  // Gallery state
  const [generatedImages, setGeneratedImages] = useState<GeneratedImage[]>([])
  const [isGenerating, setIsGenerating] = useState(false)
  const [activeGenerations, setActiveGenerations] = useState(0)
  
  // UI state
  const [showModelPicker, setShowModelPicker] = useState(false)
  const [showAspectPicker, setShowAspectPicker] = useState(false)
  const [showBatchPicker, setShowBatchPicker] = useState(false)
  const [lightboxImage, setLightboxImage] = useState<GeneratedImage | null>(null)
  const [favorites, setFavorites] = useState<Set<string>>(new Set())
  
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Calculate cost
  const totalCost = calculateCost(Array.from(selectedModels), batchSize)
  const maxRefImages = getMaxRefImages(Array.from(selectedModels))
  const selectedModelName = selectedModels.size === 1 
    ? IMAGE_MODELS[Array.from(selectedModels)[0]]?.name 
    : `${selectedModels.size} models`

  // Toggle model selection
  const toggleModel = (modelKey: string) => {
    const newSelected = new Set(selectedModels)
    if (newSelected.has(modelKey)) {
      if (newSelected.size > 1) {
        newSelected.delete(modelKey)
      }
    } else {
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
    
    const MAX_CONCURRENT = 3
    const DELAY_MS = 500
    let completed = 0
    
    const processGeneration = async (placeholder: GeneratedImage) => {
      try {
        const model = IMAGE_MODELS[placeholder.modelKey]
        const params = modelParams[placeholder.modelKey] || {}
        const payload = model.buildPayload(placeholder.prompt, placeholder.aspectRatio, params)
        
        if (referenceImages.length > 0 && model.refImages) {
          const refData = referenceImages.slice(0, model.refImages.max).map(r => r.dataUrl)
          if (model.refImages.format === 'single') {
            (payload as Record<string, unknown>)[model.refImages.param] = refData[0]
          } else {
            (payload as Record<string, unknown>)[model.refImages.param] = refData
          }
        }
        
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

  const deleteImage = (id: string) => {
    setGeneratedImages(prev => prev.filter(img => img.id !== id))
  }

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

  return (
    <div className="min-h-[calc(100vh-72px)] bg-black">
      {/* Subtle glow */}
      <div className="fixed top-0 right-0 w-[600px] h-[600px] bg-[radial-gradient(circle,rgba(255,171,0,0.05)_0%,transparent_70%)] pointer-events-none" />

      {/* Hero Section */}
      <section className="pt-24 pb-16 text-center">
        <h1 className="text-5xl md:text-6xl font-semibold text-white tracking-tight mb-6" style={{ letterSpacing: '-2px' }}>
          Create the universe.
        </h1>
        <p className="text-gray-500 text-lg max-w-xl mx-auto">
          High-fidelity generative tools for the next frontier of human creativity.
        </p>
      </section>

      {/* Prompt Section */}
      <section className="max-w-[800px] mx-auto px-6 mb-24">
        <div className={`bg-[#0a0a0a] border rounded-3xl p-6 transition-all duration-300 ${
          prompt ? 'border-[#ffab00] shadow-[0_0_30px_rgba(255,171,0,0.1)]' : 'border-[#222]'
        }`}>
          {/* Reference Images Row */}
          {referenceImages.length > 0 && (
            <div className="flex gap-2 mb-4 flex-wrap">
              {referenceImages.map(img => (
                <div key={img.id} className="relative w-14 h-14 rounded-lg overflow-hidden group">
                  <img src={img.dataUrl} alt="" className="w-full h-full object-cover" />
                  <button
                    onClick={() => removeRefImage(img.id)}
                    className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-xl transition-opacity cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Textarea */}
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Imagine something impossible..."
            className="w-full bg-transparent text-white text-lg resize-none outline-none min-h-[100px] placeholder:text-[#333]"
          />
          
          {/* Footer */}
          <div className="flex items-center justify-between mt-5 pt-5 border-t border-[#1a1a1a]">
            <div className="flex gap-3 flex-wrap">
              {/* Model Picker */}
              <div className="relative">
                <button
                  onClick={() => { setShowModelPicker(!showModelPicker); setShowAspectPicker(false); setShowBatchPicker(false) }}
                  className="px-3 py-1.5 border border-[#1a1a1a] rounded-full text-xs text-gray-400 hover:border-[#333] hover:text-white transition-all cursor-pointer"
                >
                  {selectedModelName}
                </button>
                
                {showModelPicker && (
                  <div className="absolute top-full left-0 mt-2 bg-[#0a0a0a] border border-[#222] rounded-xl p-3 min-w-[280px] z-50 shadow-2xl">
                    <div className="text-xs text-gray-500 uppercase tracking-wider mb-2">Select Models</div>
                    <div className="space-y-1 max-h-[300px] overflow-y-auto">
                      {MODEL_ORDER.map(key => {
                        const model = IMAGE_MODELS[key]
                        const isSelected = selectedModels.has(key)
                        return (
                          <button
                            key={key}
                            onClick={() => toggleModel(key)}
                            className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between transition-all cursor-pointer ${
                              isSelected ? 'bg-[#ffab00]/10 text-white' : 'text-gray-400 hover:bg-white/5 hover:text-white'
                            }`}
                          >
                            <span className="text-sm">{model.name}</span>
                            <span className="text-xs text-green-500">${model.cost.toFixed(2)}</span>
                          </button>
                        )
                      })}
                    </div>
                    <button
                      onClick={() => setShowModelPicker(false)}
                      className="w-full mt-3 py-2 bg-white text-black rounded-full text-sm font-medium cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                )}
              </div>

              {/* Aspect Picker */}
              <div className="relative">
                <button
                  onClick={() => { setShowAspectPicker(!showAspectPicker); setShowModelPicker(false); setShowBatchPicker(false) }}
                  className="px-3 py-1.5 border border-[#1a1a1a] rounded-full text-xs text-gray-400 hover:border-[#333] hover:text-white transition-all cursor-pointer"
                >
                  {selectedAspect}
                </button>
                
                {showAspectPicker && (
                  <div className="absolute top-full left-0 mt-2 bg-[#0a0a0a] border border-[#222] rounded-xl p-3 min-w-[180px] z-50 shadow-2xl">
                    <div className="text-xs text-gray-500 uppercase tracking-wider mb-2">Aspect Ratio</div>
                    <div className="grid grid-cols-3 gap-1">
                      {Object.keys(ASPECT_RATIOS).map(ratio => (
                        <button
                          key={ratio}
                          onClick={() => { setSelectedAspect(ratio); setShowAspectPicker(false) }}
                          className={`px-2 py-1.5 rounded text-xs transition-all cursor-pointer ${
                            selectedAspect === ratio
                              ? 'bg-white text-black'
                              : 'text-gray-400 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          {ratio}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Batch Size Picker */}
              <div className="relative">
                <button
                  onClick={() => { setShowBatchPicker(!showBatchPicker); setShowModelPicker(false); setShowAspectPicker(false) }}
                  className="px-3 py-1.5 border border-[#1a1a1a] rounded-full text-xs text-gray-400 hover:border-[#333] hover:text-white transition-all cursor-pointer"
                >
                  ×{batchSize}
                </button>
                
                {showBatchPicker && (
                  <div className="absolute top-full left-0 mt-2 bg-[#0a0a0a] border border-[#222] rounded-xl p-3 z-50 shadow-2xl">
                    <div className="text-xs text-gray-500 uppercase tracking-wider mb-2">Images per model</div>
                    <div className="flex gap-1">
                      {[1, 2, 3, 4].map(n => (
                        <button
                          key={n}
                          onClick={() => { setBatchSize(n); setShowBatchPicker(false) }}
                          className={`w-10 h-10 rounded-lg text-sm transition-all cursor-pointer ${
                            batchSize === n
                              ? 'bg-white text-black font-medium'
                              : 'text-gray-400 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Reference Image Upload */}
              {maxRefImages > 0 && (
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 border border-[#1a1a1a] rounded-full text-xs text-gray-400 hover:border-[#333] hover:text-white transition-all cursor-pointer"
                >
                  + Ref Image
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleRefImageUpload}
                className="hidden"
              />

              {/* Cost Display */}
              <span className="px-3 py-1.5 text-xs text-[#ffab00]">
                ${totalCost.toFixed(2)}
              </span>
            </div>

            {/* Generate Button */}
            <button
              onClick={generateImages}
              disabled={!prompt.trim() || selectedModels.size === 0 || isGenerating}
              className={`px-8 py-3 rounded-full text-base font-bold transition-all cursor-pointer ${
                isGenerating
                  ? 'bg-[#ffab00]/20 text-[#ffab00]'
                  : 'bg-white text-black hover:scale-[1.02] hover:opacity-90'
              } disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              {isGenerating ? (
                <span className="flex items-center gap-2">
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Generating...
                </span>
              ) : (
                'Generate Image'
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Results Section */}
      {generatedImages.length > 0 && (
        <section className="max-w-[1400px] mx-auto px-10 pb-24">
          <div className="flex items-center justify-between mb-10 pb-5 border-b border-[#222]">
            <h2 className="text-xl font-medium text-white">Recent generations</h2>
            <div className="flex gap-3">
              <button className="px-3 py-1.5 border border-[#1a1a1a] rounded-full text-xs text-gray-400 hover:border-[#333] hover:text-white transition-all cursor-pointer">
                Download All
              </button>
              <button className="px-3 py-1.5 border border-[#1a1a1a] rounded-full text-xs text-gray-400 hover:border-[#333] hover:text-white transition-all cursor-pointer">
                View History
              </button>
            </div>
          </div>

          <div className="grid grid-cols-[repeat(auto-fill,minmax(400px,1fr))] gap-6">
            {generatedImages.map(image => (
              <div
                key={image.id}
                className="relative bg-[#0a0a0a] rounded-xl overflow-hidden group"
                style={{ aspectRatio: '1' }}
              >
                {image.status === 'generating' ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                    <svg className="animate-spin h-10 w-10 text-[#ffab00]" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    <span className="text-sm text-gray-500">{image.modelName}</span>
                  </div>
                ) : image.status === 'failed' ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-red-500/5">
                    <span className="text-3xl">❌</span>
                    <span className="text-sm text-red-400">Generation failed</span>
                    <button
                      onClick={() => deleteImage(image.id)}
                      className="text-xs text-gray-500 hover:text-white mt-2 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <>
                    <img
                      src={image.imageUrl}
                      alt={image.prompt}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 cursor-pointer"
                      onClick={() => setLightboxImage(image)}
                    />
                    
                    {/* Hover Overlay */}
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between p-6">
                      <div className="flex gap-3">
                        <button
                          onClick={() => downloadImage(image)}
                          className="w-10 h-10 rounded-full bg-white/10 backdrop-blur border border-white/10 flex items-center justify-center text-white hover:bg-white/20 transition-colors cursor-pointer"
                        >
                          📥
                        </button>
                        <button
                          onClick={() => setLightboxImage(image)}
                          className="w-10 h-10 rounded-full bg-white/10 backdrop-blur border border-white/10 flex items-center justify-center text-white hover:bg-white/20 transition-colors cursor-pointer"
                        >
                          🔍
                        </button>
                        <button
                          onClick={() => toggleFavorite(image.id)}
                          className={`w-10 h-10 rounded-full backdrop-blur border border-white/10 flex items-center justify-center transition-colors cursor-pointer ${
                            favorites.has(image.id) ? 'bg-[#ffab00] text-black' : 'bg-white/10 text-white hover:bg-white/20'
                          }`}
                        >
                          ⭐
                        </button>
                        <button
                          onClick={() => deleteImage(image.id)}
                          className="w-10 h-10 rounded-full bg-white/10 backdrop-blur border border-white/10 flex items-center justify-center text-white hover:bg-red-500/50 transition-colors cursor-pointer"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Empty State */}
      {generatedImages.length === 0 && (
        <section className="max-w-[1400px] mx-auto px-10 pb-24">
          <div className="flex items-center justify-between mb-10 pb-5 border-b border-[#222]">
            <h2 className="text-xl font-medium text-white">Recent generations</h2>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(400px,1fr))] gap-6">
            {[1, 2, 3, 4].map(i => (
              <div
                key={i}
                className="bg-[#0a0a0a] rounded-xl aspect-square flex items-center justify-center"
              >
                <span className="text-gray-800 text-sm">Your creations will appear here</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 bg-black/95 z-50 flex items-center justify-center p-8"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="max-w-5xl max-h-full flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightboxImage.imageUrl}
              alt={lightboxImage.prompt}
              className="max-h-[75vh] object-contain rounded-xl"
            />
            <div className="mt-6 text-center max-w-2xl">
              <span className="text-sm text-gray-500">{lightboxImage.modelName} • {lightboxImage.aspectRatio}</span>
              <p className="text-white mt-3 text-lg">{lightboxImage.prompt}</p>
              <div className="flex justify-center gap-4 mt-6">
                <button
                  onClick={() => {
                    setPrompt(lightboxImage.prompt)
                    setLightboxImage(null)
                  }}
                  className="px-5 py-2.5 bg-white text-black rounded-full text-sm font-semibold hover:opacity-90 cursor-pointer"
                >
                  Use This Prompt
                </button>
                <button
                  onClick={() => navigator.clipboard.writeText(lightboxImage.prompt)}
                  className="px-5 py-2.5 border border-[#333] text-white rounded-full text-sm hover:border-white cursor-pointer"
                >
                  Copy Prompt
                </button>
                <button
                  onClick={() => downloadImage(lightboxImage)}
                  className="px-5 py-2.5 border border-[#333] text-white rounded-full text-sm hover:border-white cursor-pointer"
                >
                  Download
                </button>
              </div>
            </div>
          </div>
          <button
            onClick={() => setLightboxImage(null)}
            className="absolute top-8 right-8 text-4xl text-gray-600 hover:text-white transition-colors cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {/* Click outside to close dropdowns */}
      {(showModelPicker || showAspectPicker || showBatchPicker) && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => { setShowModelPicker(false); setShowAspectPicker(false); setShowBatchPicker(false) }}
        />
      )}
    </div>
  )
}
