'use client'

import { useState, useRef, useEffect } from 'react'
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

  // Reuse prompt and settings
  const reuseImage = (image: GeneratedImage) => {
    setPrompt(image.prompt)
    setSelectedAspect(image.aspectRatio)
    setSelectedModels(new Set([image.modelKey]))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Drag and Drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()

    const files = e.dataTransfer.files
    if (files && files.length > 0) {
      // Handle file drop
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue
        if (referenceImages.length >= maxRefImages && maxRefImages > 0) break
        
        const dataUrl = await readFileAsDataUrl(file)
        const resizedDataUrl = await resizeImage(dataUrl, 768, 200)
        
        setReferenceImages(prev => [...prev, {
          id: crypto.randomUUID(),
          file,
          dataUrl: resizedDataUrl
        }])
      }
    } else {
      // Handle internal drag (e.g. from gallery)
      const imageData = e.dataTransfer.getData('application/x-wizardgenie-image')
      if (imageData) {
        const image = JSON.parse(imageData) as GeneratedImage
        if (referenceImages.length >= maxRefImages && maxRefImages > 0) return

        const response = await fetch(image.imageUrl)
        const blob = await response.blob()
        const file = new File([blob], `ref-${image.id}.png`, { type: 'image/png' })
        const resizedDataUrl = await resizeImage(image.imageUrl, 768, 200)

        setReferenceImages(prev => [...prev, {
          id: crypto.randomUUID(),
          file,
          dataUrl: resizedDataUrl
        }])
      }
    }
  }

  return (
    <div className="min-h-screen bg-black">
      {/* Glow background effect */}
      <div className="fixed top-0 right-0 w-[600px] h-[600px] bg-[radial-gradient(circle,rgba(255,171,0,0.05)_0%,transparent_70%)] pointer-events-none z-0" />

      <main className="relative z-10">
        {/* Hero Section - Matching Mockup Scale */}
        <section className="pt-[160px] pb-20 max-w-[1000px] mx-auto text-center px-6">
          <h1 className="text-[56px] font-semibold text-white tracking-[-2px] leading-[1.1] mb-6">
            Create the universe.
          </h1>
          <p className="text-[#888] text-lg max-w-[600px] mx-auto">
            High-fidelity generative tools for the next frontier of human creativity.
          </p>
        </section>

        {/* Prompt Section - Floating exactly like mockup */}
        <section className="max-w-[800px] mx-auto px-6 mb-[100px]">
          <div 
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            className="bg-[#0a0a0a] border border-[#222] rounded-[24px] p-6 transition-all duration-300 focus-within:border-[#ffab00] focus-within:shadow-[0_0_30px_rgba(255,171,0,0.1)]"
          >
            {/* Reference Images Row */}
            {referenceImages.length > 0 && (
              <div className="flex gap-3 mb-5 flex-wrap">
                {referenceImages.map(img => (
                  <div key={img.id} className="relative w-14 h-14 rounded-xl overflow-hidden group">
                    <img src={img.dataUrl} alt="" className="w-full h-full object-cover" />
                    <button
                      onClick={() => removeRefImage(img.id)}
                      className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-xl transition-opacity cursor-pointer"
                    >
                      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                      </svg>
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Textarea - Exactly like mockup styling */}
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Imagine something impossible..."
              className="w-full bg-transparent text-white text-lg font-normal resize-none outline-none min-h-[100px] placeholder:text-[#333]"
            />
            
            {/* Footer / Settings row */}
            <div className="flex items-center justify-between mt-5 pt-5 border-t border-[#1a1a1a]">
              <div className="flex gap-4 flex-wrap">
                {/* Model Selector Pill */}
                <div className="relative">
                  <button
                    onClick={() => { setShowModelPicker(!showModelPicker); setShowAspectPicker(false); setShowBatchPicker(false) }}
                    className="bg-transparent border border-[#1a1a1a] text-[#888] px-3 py-1 rounded-full text-[12px] font-medium hover:border-[#333] hover:text-white transition-all cursor-pointer flex items-center gap-2"
                  >
                    <span>{selectedModelName}</span>
                    <svg className={`w-3 h-3 transition-transform ${showModelPicker ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="6 9 12 15 18 9"></polyline>
                    </svg>
                  </button>
                  
                  {showModelPicker && (
                    <div className="absolute top-full left-0 mt-3 bg-[#0a0a0a] border border-[#222] rounded-xl p-3 min-w-[280px] z-[100] shadow-2xl animate-in fade-in zoom-in duration-200">
                      <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-3 px-2">Select Models</div>
                      <div className="space-y-1 max-h-[300px] overflow-y-auto custom-scrollbar pr-1">
                        {MODEL_ORDER.map(key => {
                          const model = IMAGE_MODELS[key]
                          const isSelected = selectedModels.has(key)
                          return (
                            <div key={key} className="space-y-1">
                              <button
                                onClick={() => toggleModel(key)}
                                className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between transition-all cursor-pointer ${
                                  isSelected ? 'bg-[#ffab00]/10 text-white' : 'text-gray-400 hover:bg-white/5 hover:text-white'
                                }`}
                              >
                                <div className="flex flex-col">
                                  <span className="text-sm font-medium">{model.name}</span>
                                  {isSelected && Object.keys(model.params).length > 0 && (
                                    <span className="text-[10px] text-gray-500">Params available</span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] text-green-500 font-semibold">${model.cost.toFixed(2)}</span>
                                  {isSelected && (
                                    <svg className="w-3.5 h-3.5 text-[#ffab00]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                      <polyline points="20 6 9 17 4 12"></polyline>
                                    </svg>
                                  )}
                                </div>
                              </button>
                              
                              {/* Inline Params if selected */}
                              {isSelected && Object.keys(model.params).length > 0 && (
                                <div className="ml-3 pl-3 border-l border-[#1a1a1a] py-2 space-y-3">
                                  {Object.entries(model.params).map(([pKey, p]) => (
                                    <div key={pKey} className="space-y-1.5">
                                      <label className="text-[10px] text-gray-500 uppercase tracking-wider">{p.label}</label>
                                      {p.type === 'enum' ? (
                                        <select 
                                          value={(modelParams[key]?.[pKey] as string) ?? p.default}
                                          onChange={(e) => setModelParams(prev => ({ ...prev, [key]: { ...prev[key], [pKey]: e.target.value } }))}
                                          className="w-full bg-black border border-[#1a1a1a] rounded-lg px-2 py-1 text-xs text-white outline-none focus:border-[#ffab00]"
                                        >
                                          {p.options?.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                                        </select>
                                      ) : p.type === 'bool' ? (
                                        <button 
                                          onClick={() => setModelParams(prev => ({ ...prev, [key]: { ...prev[key], [pKey]: !(prev[key]?.[pKey] ?? p.default) } }))}
                                          className={`px-3 py-1 rounded-full text-[10px] font-bold transition-colors ${
                                            (modelParams[key]?.[pKey] ?? p.default) ? 'bg-[#ffab00] text-black' : 'bg-white/5 text-gray-500'
                                          }`}
                                        >
                                          {(modelParams[key]?.[pKey] ?? p.default) ? 'ON' : 'OFF'}
                                        </button>
                                      ) : (
                                        <div className="flex items-center gap-2">
                                          <input 
                                            type="range"
                                            min={p.min}
                                            max={p.max}
                                            step={p.step || 1}
                                            value={(modelParams[key]?.[pKey] as number) ?? p.default}
                                            onChange={(e) => setModelParams(prev => ({ ...prev, [key]: { ...prev[key], [pKey]: Number(e.target.value) } }))}
                                            className="flex-1 accent-[#ffab00] h-1 bg-[#111] rounded-full appearance-none"
                                          />
                                          <span className="text-[10px] font-mono text-gray-400 w-6">{String(modelParams[key]?.[pKey] ?? p.default)}</span>
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                      <button
                        onClick={() => setShowModelPicker(false)}
                        className="w-full mt-3 py-2 bg-white text-black rounded-full text-[13px] font-bold cursor-pointer transition-transform active:scale-[0.98]"
                      >
                        Done
                      </button>
                    </div>
                  )}
                </div>

                {/* Aspect Ratio Pill */}
                <div className="relative">
                  <button
                    onClick={() => { setShowAspectPicker(!showAspectPicker); setShowModelPicker(false); setShowBatchPicker(false) }}
                    className="bg-transparent border border-[#1a1a1a] text-[#888] px-3 py-1 rounded-full text-[12px] font-medium hover:border-[#333] hover:text-white transition-all cursor-pointer flex items-center gap-2"
                  >
                    <span>{selectedAspect}</span>
                    <svg className={`w-3 h-3 transition-transform ${showAspectPicker ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="6 9 12 15 18 9"></polyline>
                    </svg>
                  </button>
                  
                  {showAspectPicker && (
                    <div className="absolute top-full left-0 mt-3 bg-[#0a0a0a] border border-[#222] rounded-xl p-3 min-w-[180px] z-[100] shadow-2xl animate-in fade-in zoom-in duration-200">
                      <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-3 px-2">Aspect Ratio</div>
                      <div className="grid grid-cols-3 gap-2">
                        {Object.keys(ASPECT_RATIOS).map(ratio => (
                          <button
                            key={ratio}
                            onClick={() => { setSelectedAspect(ratio); setShowAspectPicker(false) }}
                            className={`px-2 py-1.5 rounded-lg text-[12px] font-medium transition-all cursor-pointer ${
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

                {/* Batch Size Pill */}
                <div className="relative">
                  <button
                    onClick={() => { setShowBatchPicker(!showBatchPicker); setShowModelPicker(false); setShowAspectPicker(false) }}
                    className="bg-transparent border border-[#1a1a1a] text-[#888] px-3 py-1 rounded-full text-[12px] font-medium hover:border-[#333] hover:text-white transition-all cursor-pointer flex items-center gap-2"
                  >
                    <span>×{batchSize}</span>
                    <svg className={`w-3 h-3 transition-transform ${showBatchPicker ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="6 9 12 15 18 9"></polyline>
                    </svg>
                  </button>
                  
                  {showBatchPicker && (
                    <div className="absolute top-full left-0 mt-3 bg-[#0a0a0a] border border-[#222] rounded-xl p-3 z-[100] shadow-2xl animate-in fade-in zoom-in duration-200">
                      <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-3 px-2">Quantity</div>
                      <div className="flex gap-2">
                        {[1, 2, 3, 4].map(n => (
                          <button
                            key={n}
                            onClick={() => { setBatchSize(n); setShowBatchPicker(false) }}
                            className={`w-10 h-10 rounded-lg text-sm font-bold transition-all cursor-pointer ${
                              batchSize === n
                                ? 'bg-white text-black'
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

                {/* Ref Image Pill */}
                {(maxRefImages > 0 || selectedModels.size === 0) && (
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="bg-transparent border border-[#1a1a1a] text-[#888] px-3 py-1 rounded-full text-[12px] font-medium hover:border-[#333] hover:text-white transition-all cursor-pointer flex items-center gap-2"
                  >
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                      <polyline points="17 8 12 3 7 8"></polyline>
                      <line x1="12" y1="3" x2="12" y2="15"></line>
                    </svg>
                    <span>{referenceImages.length > 0 ? `${referenceImages.length} Ref` : '+ Ref Image'}</span>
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
              </div>

              {/* Generate Button - Styled exactly like mockup */}
              <button
                onClick={generateImages}
                disabled={!prompt.trim() || selectedModels.size === 0 || isGenerating}
                className={`bg-white text-black border-none px-8 py-3 rounded-full text-[15px] font-bold transition-all cursor-pointer active:scale-[0.98] ${
                  isGenerating ? 'opacity-50 cursor-wait' : 'hover:scale-[1.02] hover:opacity-90'
                } disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_4px_20px_rgba(255,255,255,0.1)] flex items-center gap-2`}
              >
                {isGenerating && (
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                )}
                {isGenerating ? 'Generating...' : 'Generate Image'}
              </button>
            </div>
          </div>
          {/* Estimated cost display */}
          <div className="text-center mt-4 text-[11px] font-semibold text-[#ffab00] uppercase tracking-[0.1em] opacity-80">
            Estimated: ${totalCost.toFixed(2)}
          </div>
        </section>

        {/* Results Section - Premium Layout */}
        <section className="px-10 pb-[100px] max-w-[1400px] mx-auto">
          <div className="flex items-center justify-between mb-10 pb-5 border-b border-[#222]">
            <h2 className="text-xl font-medium text-white tracking-tight">Recent generations</h2>
            <button className="bg-transparent border border-[#1a1a1a] text-[#888] px-4 py-1.5 rounded-full text-[12px] font-medium hover:border-[#333] hover:text-white transition-all cursor-pointer">
              View History
            </button>
          </div>

          <div className="grid grid-cols-[repeat(auto-fill,minmax(400px,1fr))] gap-6">
            {generatedImages.map(image => (
              <div
                key={image.id}
                draggable
                onDragStart={(e) => e.dataTransfer.setData('application/x-wizardgenie-image', JSON.stringify(image))}
                className="relative bg-[#0a0a0a] rounded-xl overflow-hidden group aspect-square"
              >
                {image.status === 'generating' ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-gradient-to-br from-[#0a0a0a] to-[#111]">
                    <div className="w-12 h-12 border-2 border-[#ffab00]/20 border-t-[#ffab00] rounded-full animate-spin" />
                    <span className="text-[12px] font-semibold text-gray-500 uppercase tracking-widest">{image.modelName}</span>
                  </div>
                ) : image.status === 'failed' ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-red-500/5">
                    <svg className="w-10 h-10 text-red-500/30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <circle cx="12" cy="12" r="10"></circle>
                      <line x1="12" y1="8" x2="12" y2="12"></line>
                      <line x1="12" y1="16" x2="12.01" y2="16"></line>
                    </svg>
                    <span className="text-sm text-red-400 font-medium">Generation failed</span>
                    <button
                      onClick={() => deleteImage(image.id)}
                      className="text-[11px] text-gray-500 hover:text-white mt-4 uppercase tracking-widest transition-colors cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <>
                    <a 
                      href={image.imageUrl} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      onClick={(e) => { e.preventDefault(); setLightboxImage(image) }}
                      onAuxClick={(e) => { if (e.button === 1) { window.open(image.imageUrl, '_blank') } }}
                    >
                      <img
                        src={image.imageUrl}
                        alt={image.prompt}
                        className="w-full h-full object-cover transition-transform duration-[800ms] group-hover:scale-105 cursor-pointer"
                      />
                    </a>
                    
                    {/* Hover Overlay - Sophisticated SVG Icons */}
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-all duration-300 flex items-end justify-between p-6">
                      <div className="flex gap-2.5">
                        <button
                          onClick={() => downloadImage(image)}
                          title="Download"
                          className="w-10 h-10 rounded-full bg-white/10 backdrop-blur-[12px] border border-white/10 flex items-center justify-center text-white hover:bg-white/25 transition-all cursor-pointer shadow-xl active:scale-90"
                        >
                          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                            <polyline points="7 10 12 15 17 10"></polyline>
                            <line x1="12" y1="15" x2="12" y2="3"></line>
                          </svg>
                        </button>
                        <button
                          onClick={() => setLightboxImage(image)}
                          title="Zoom"
                          className="w-10 h-10 rounded-full bg-white/10 backdrop-blur-[12px] border border-white/10 flex items-center justify-center text-white hover:bg-white/25 transition-all cursor-pointer shadow-xl active:scale-90"
                        >
                          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="11" cy="11" r="8"></circle>
                            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                            <line x1="11" y1="8" x2="11" y2="14"></line>
                            <line x1="8" y1="11" x2="14" y2="11"></line>
                          </svg>
                        </button>
                        <button
                          onClick={() => reuseImage(image)}
                          title="Reuse Prompt & Settings"
                          className="w-10 h-10 rounded-full bg-white/10 backdrop-blur-[12px] border border-white/10 flex items-center justify-center text-white hover:bg-[#ffab00]/80 transition-all cursor-pointer shadow-xl active:scale-90"
                        >
                          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 2v6h-6"></path>
                            <path d="M3 12a9 9 0 0 1 15-6.7L21 8"></path>
                            <path d="M3 22v-6h6"></path>
                            <path d="M21 12a9 9 0 0 1-15 6.7L3 16"></path>
                          </svg>
                        </button>
                        <button
                          onClick={() => toggleFavorite(image.id)}
                          title="Favorite"
                          className={`w-10 h-10 rounded-full backdrop-blur-[12px] border border-white/10 flex items-center justify-center transition-all cursor-pointer shadow-xl active:scale-90 ${
                            favorites.has(image.id) ? 'bg-[#ffab00] text-black' : 'bg-white/10 text-white hover:bg-white/25'
                          }`}
                        >
                          <svg className="w-5 h-5" viewBox="0 0 24 24" fill={favorites.has(image.id) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                          </svg>
                        </button>
                      </div>
                      <button
                        onClick={() => deleteImage(image.id)}
                        title="Delete"
                        className="w-10 h-10 rounded-full bg-white/10 backdrop-blur-[12px] border border-white/10 flex items-center justify-center text-white hover:bg-red-500/60 transition-all cursor-pointer shadow-xl active:scale-90"
                      >
                        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="3 6 5 6 21 6"></polyline>
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                        </svg>
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
            
            {/* Empty state slots - exactly like mockup results section */}
            {generatedImages.length === 0 && [1, 2, 3, 4].map(i => (
              <div
                key={i}
                className="bg-[#0a0a0a] rounded-xl aspect-square flex items-center justify-center border border-[#111]"
              >
                <div className="w-12 h-[1px] bg-white/5" />
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Lightbox - High Fidelity Styling */}
      {lightboxImage && (
        <div
          className="fixed inset-0 bg-black/95 z-[2000] flex items-center justify-center p-8 backdrop-blur-xl transition-all animate-in fade-in duration-300"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="max-w-5xl w-full flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative group w-full flex justify-center">
              <img
                src={lightboxImage.imageUrl}
                alt={lightboxImage.prompt}
                className="max-h-[75vh] object-contain rounded-2xl shadow-[0_20px_60px_rgba(0,0,0,0.8)]"
              />
            </div>
            <div className="mt-8 text-center max-w-3xl">
              <div className="flex items-center justify-center gap-3 mb-4">
                <span className="text-[10px] font-bold text-[#ffab00] uppercase tracking-[0.2em] bg-[#ffab00]/10 px-3 py-1 rounded-full">
                  {lightboxImage.modelName}
                </span>
                <span className="text-[10px] font-bold text-gray-500 uppercase tracking-[0.2em] bg-white/5 px-3 py-1 rounded-full">
                  {lightboxImage.aspectRatio}
                </span>
              </div>
              <p className="text-white text-xl font-medium leading-relaxed px-6">{lightboxImage.prompt}</p>
              
              <div className="flex justify-center gap-4 mt-10">
                <button
                  onClick={() => {
                    reuseImage(lightboxImage)
                    setLightboxImage(null)
                  }}
                  className="px-8 py-3 bg-white text-black rounded-full text-[14px] font-bold hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer shadow-xl"
                >
                  Use Prompt
                </button>
                <button
                  onClick={() => navigator.clipboard.writeText(lightboxImage.prompt)}
                  className="px-8 py-3 border border-[#222] text-white rounded-full text-[14px] font-bold hover:border-white hover:bg-white/5 transition-all cursor-pointer shadow-xl"
                >
                  Copy Prompt
                </button>
                <button
                  onClick={() => downloadImage(lightboxImage)}
                  className="px-8 py-3 border border-[#222] text-white rounded-full text-[14px] font-bold hover:border-white hover:bg-white/5 transition-all cursor-pointer shadow-xl"
                >
                  Download
                </button>
              </div>
            </div>
          </div>
          <button
            onClick={() => setLightboxImage(null)}
            className="absolute top-10 right-10 text-5xl text-gray-600 hover:text-white transition-all cursor-pointer p-2"
          >
            <svg className="w-12 h-12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
      )}

      {/* Footer - Matching Mockup */}
      <footer className="py-[100px] border-t border-[#222] text-center bg-black relative z-10">
        <span className="text-2xl font-bold text-white tracking-tighter mb-8 block">WizardGenie</span>
        <div className="flex justify-center gap-10 mb-10">
          <a href="#" className="text-[#888] text-[14px] font-medium hover:text-white transition-colors decoration-none">About</a>
          <a href="#" className="text-[#888] text-[14px] font-medium hover:text-white transition-colors decoration-none">Pricing</a>
          <a href="#" className="text-[#888] text-[14px] font-medium hover:text-white transition-colors decoration-none">Privacy</a>
          <a href="#" className="text-[#888] text-[14px] font-medium hover:text-white transition-colors decoration-none">Terms</a>
        </div>
        <p className="text-[#333] text-[12px] font-medium tracking-widest uppercase">© 2026 WizardGenie. All rights reserved.</p>
      </footer>

      {/* Global Overlays for Dropdowns */}
      {(showModelPicker || showAspectPicker || showBatchPicker) && (
        <div
          className="fixed inset-0 z-[40]"
          onClick={() => { setShowModelPicker(false); setShowAspectPicker(false); setShowBatchPicker(false) }}
        />
      )}
    </div>
  )
}
