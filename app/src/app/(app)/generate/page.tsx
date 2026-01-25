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
  const [expandedModel, setExpandedModel] = useState<string | null>(null)
  
  // Gallery state
  const [generatedImages, setGeneratedImages] = useState<GeneratedImage[]>([])
  const [isGenerating, setIsGenerating] = useState(false)
  const [activeGenerations, setActiveGenerations] = useState(0)
  
  // UI state
  const [lightboxImage, setLightboxImage] = useState<GeneratedImage | null>(null)
  const [favorites, setFavorites] = useState<Set<string>>(new Set())
  const [isDraggingOver, setIsDraggingOver] = useState(false)
  const [refWarning, setRefWarning] = useState<string | null>(null)
  
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Calculate cost and limits
  const totalCost = calculateCost(Array.from(selectedModels), batchSize)
  const maxRefImages = getMaxRefImages(Array.from(selectedModels))
  const refImagesExceedLimit = maxRefImages > 0 && referenceImages.length > maxRefImages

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
    
    // Check if ref images exceed new limit
    const newMaxRef = getMaxRefImages(Array.from(newSelected))
    if (newMaxRef > 0 && referenceImages.length > newMaxRef) {
      setRefWarning(`${IMAGE_MODELS[modelKey].name} only supports ${newMaxRef} reference images. Extra images will be ignored.`)
      setTimeout(() => setRefWarning(null), 4000)
    }
  }

  // Handle reference image upload
  const addReferenceImage = async (dataUrl: string, file?: File) => {
    const resizedDataUrl = await resizeImage(dataUrl, 768, 200)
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

  const reuseImage = (image: GeneratedImage) => {
    setPrompt(image.prompt)
    setSelectedAspect(image.aspectRatio)
    setSelectedModels(new Set([image.modelKey]))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Drag and Drop handlers for reference images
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
        await addReferenceImage(image.imageUrl)
      }
    }
  }

  return (
    <div className="min-h-screen bg-black">
      {/* Glow background effect */}
      <div className="fixed top-0 right-0 w-[600px] h-[600px] bg-[radial-gradient(circle,rgba(120,160,255,0.08)_0%,transparent_70%)] pointer-events-none z-0" />

      {/* Warning Toast */}
      {refWarning && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-[3000] bg-[#8fb4ff] text-black px-6 py-3 rounded-full text-sm font-semibold shadow-xl animate-in fade-in slide-in-from-top duration-300">
          {refWarning}
        </div>
      )}

      <main className="relative z-10">
        {/* Workspace Section */}
        <section className="max-w-[1100px] mx-auto px-6 pt-[120px] mb-10">
          {/* Prompt + Reference Row */}
          <div className="grid grid-cols-1 md:grid-cols-[1fr_240px] gap-4 mb-6">
            {/* Prompt Box */}
            <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-4">
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe the image you want to create..."
                className="w-full bg-transparent text-white text-base resize-none outline-none min-h-[70px] placeholder:text-[#444]"
              />
              <div className="mt-3 text-[11px] text-[#444]">
                Tip: Drag a generated image into refs to reuse it.
              </div>
            </div>

            {/* Compact Reference Drop Zone */}
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border border-dashed rounded-xl p-3 transition-all cursor-pointer ${
                isDraggingOver
                  ? 'border-[#8fb4ff] bg-[#8fb4ff]/10'
                  : 'border-[#222] hover:border-[#444] bg-[#0a0a0a]'
              }`}
            >
              <div className="flex items-center gap-2 text-[#666] text-xs mb-2">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                  <circle cx="8.5" cy="8.5" r="1.5"></circle>
                  <polyline points="21 15 16 10 5 21"></polyline>
                </svg>
                Drop refs or click
              </div>

              {referenceImages.length > 0 ? (
                <div className="flex gap-2 flex-wrap">
                  {referenceImages.map((img, idx) => (
                    <div
                      key={img.id}
                      className={`relative w-12 h-12 rounded-lg overflow-hidden group ${
                        maxRefImages > 0 && idx >= maxRefImages ? 'opacity-40 ring-2 ring-red-500/50' : ''
                      }`}
                    >
                      <img src={img.dataUrl} alt="" className="w-full h-full object-cover" />
                      <button
                        onClick={(e) => { e.stopPropagation(); removeRefImage(img.id) }}
                        className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity"
                      >
                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <line x1="18" y1="6" x2="6" y2="18"></line>
                          <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                      </button>
                      {maxRefImages > 0 && idx >= maxRefImages && (
                        <div className="absolute inset-0 flex items-center justify-center bg-red-500/20">
                          <span className="text-[7px] text-red-400 font-bold">EXCESS</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-[#444]">
                  Drag generated images here too.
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

          {/* Ref limit indicator */}
          {referenceImages.length > 0 && (
            <div className={`text-[11px] font-medium mb-6 ${refImagesExceedLimit ? 'text-red-400' : 'text-[#555]'}`}>
              {referenceImages.length} / {maxRefImages > 0 ? maxRefImages : '∞'} reference images
              {refImagesExceedLimit && ' — extra images will be ignored'}
            </div>
          )}

          {/* Model Selection - Ultra Dense List */}
          <div className="mb-8">
            <div className="flex items-center justify-between mb-3 px-1">
              <div className="text-[10px] text-[#555] uppercase tracking-widest font-bold">Select Models</div>
              <div className="text-[10px] text-[#444]">{selectedModels.size} selected</div>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2">
              {MODEL_ORDER.map(key => {
                const model = IMAGE_MODELS[key]
                const isSelected = selectedModels.has(key)
                const isExpanded = expandedModel === key
                const hasParams = Object.keys(model.params).length > 0
                
                return (
                  <div key={key} className="relative group/model">
                    <div 
                      className={`flex items-center justify-between p-1.5 rounded-lg transition-all border ${
                        isSelected 
                          ? 'bg-[#0f1626] border-[#8fb4ff]/30 ring-1 ring-[#8fb4ff]/20' 
                          : 'bg-transparent border-transparent hover:bg-white/5'
                      }`}
                    >
                      <button
                        onClick={() => toggleModel(key)}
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
                            <span className="text-[#8fb4ff]/70 font-bold">${model.cost.toFixed(2)}</span>
                            <span>•</span>
                            <span>{model.refImages?.max || 0} refs</span>
                          </div>
                        </div>
                      </button>

                      {isSelected && hasParams && (
                        <button
                          onClick={() => setExpandedModel(isExpanded ? null : key)}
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
                      )}
                    </div>

                    {/* Popover Settings - Floating */}
                    {isSelected && isExpanded && hasParams && (
                      <div className="absolute left-0 top-full mt-2 w-[240px] bg-[#0d0d0d] border border-[#333] rounded-xl p-4 shadow-2xl z-[200] space-y-4 animate-in fade-in zoom-in duration-150">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] font-bold text-white uppercase tracking-wider">{model.name} Settings</span>
                          <button onClick={() => setExpandedModel(null)} className="text-[#555] hover:text-white">
                            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                          </button>
                        </div>
                        {Object.entries(model.params).map(([pKey, p]) => (
                          <div key={pKey} className="space-y-1.5">
                            <label className="text-[9px] text-[#666] uppercase tracking-wider font-bold">{p.label}</label>
                            {p.type === 'enum' ? (
                              <select 
                                value={(modelParams[key]?.[pKey] as string) ?? p.default}
                                onChange={(e) => setModelParams(prev => ({ ...prev, [key]: { ...prev[key], [pKey]: e.target.value } }))}
                                className="w-full bg-black border border-[#222] rounded-md px-2 py-1.5 text-xs text-white outline-none focus:border-[#8fb4ff] cursor-pointer"
                              >
                                {p.options?.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                              </select>
                            ) : p.type === 'bool' ? (
                              <button 
                                onClick={() => setModelParams(prev => ({ ...prev, [key]: { ...prev[key], [pKey]: !(prev[key]?.[pKey] ?? p.default) } }))}
                                className={`w-full py-1.5 rounded-md text-[10px] font-bold transition-colors cursor-pointer border ${
                                  (modelParams[key]?.[pKey] ?? p.default) ? 'bg-[#8fb4ff] text-black border-[#8fb4ff]' : 'bg-[#111] text-[#666] border-[#222]'
                                }`}
                              >
                                {(modelParams[key]?.[pKey] ?? p.default) ? 'ENABLED' : 'DISABLED'}
                              </button>
                            ) : (
                              <div className="flex items-center gap-3">
                                <input 
                                  type="range"
                                  min={p.min}
                                  max={p.max}
                                  step={p.step || 1}
                                  value={(modelParams[key]?.[pKey] as number) ?? p.default}
                                  onChange={(e) => setModelParams(prev => ({ ...prev, [key]: { ...prev[key], [pKey]: Number(e.target.value) } }))}
                                  className="flex-1 accent-[#8fb4ff] h-1 bg-[#222] rounded-full appearance-none cursor-pointer"
                                />
                                <span className="text-[10px] font-mono text-[#8fb4ff] w-8 text-right font-bold">{String(modelParams[key]?.[pKey] ?? p.default)}</span>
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
          </div>

          {/* Bottom Row: Aspect, Batch, Generate */}
          <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0a0a0a] rounded-xl p-4">
            <div className="flex items-center gap-4">
              {/* Aspect Ratio */}
              <div>
                <div className="text-[9px] text-[#555] uppercase tracking-wider mb-2">Aspect</div>
                <div className="flex gap-1.5 flex-wrap">
                  {Object.keys(ASPECT_RATIOS).slice(0, 5).map(ratio => (
                    <button
                      key={ratio}
                      onClick={() => setSelectedAspect(ratio)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${
                        selectedAspect === ratio
                          ? 'bg-white text-black'
                          : 'bg-[#111] text-[#666] hover:text-white border border-[#222]'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
              </div>

              {/* Batch Size */}
              <div>
                <div className="text-[9px] text-[#555] uppercase tracking-wider mb-2">Quantity</div>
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

            {/* Generate Button & Cost */}
            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="text-[9px] text-[#555] uppercase tracking-wider">Estimated</div>
                <div className="text-lg font-bold text-[#8fb4ff]">${totalCost.toFixed(2)}</div>
              </div>
              <button
                onClick={generateImages}
                disabled={!prompt.trim() || selectedModels.size === 0 || isGenerating}
                className={`px-8 py-3 rounded-lg text-[14px] font-bold transition-all cursor-pointer ${
                  isGenerating 
                    ? 'bg-[#8fb4ff]/20 text-[#8fb4ff]' 
                    : 'bg-white text-black hover:scale-[1.02] active:scale-[0.98]'
                } disabled:opacity-40 disabled:cursor-not-allowed shadow-lg`}
              >
                {isGenerating ? (
                  <span className="flex items-center gap-2">
                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    Generating...
                  </span>
                ) : (
                  `Generate ${selectedModels.size * batchSize} Image${selectedModels.size * batchSize > 1 ? 's' : ''}`
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Results Section */}
        <section className="px-6 md:px-10 pb-24 max-w-[1400px] mx-auto">
          <div className="flex items-center justify-between mb-8 pb-4 border-b border-[#1a1a1a]">
            <h2 className="text-lg font-medium text-white">Recent generations</h2>
            <span className="text-[11px] text-[#555]">{generatedImages.filter(i => i.status === 'completed').length} images</span>
          </div>

          <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-5">
            {generatedImages.map(image => (
              <div
                key={image.id}
                draggable={image.status === 'completed'}
                onDragStart={(e) => {
                  if (image.status === 'completed') {
                    e.dataTransfer.setData('application/x-wizardgenie-image', JSON.stringify(image))
                    e.dataTransfer.effectAllowed = 'copy'
                  }
                }}
                className={`relative bg-[#0a0a0a] rounded-xl overflow-hidden group ${
                  image.status === 'completed' ? 'cursor-grab active:cursor-grabbing' : ''
                }`}
                style={{ aspectRatio: image.aspectRatio.replace(':', '/') }}
              >
                {image.status === 'generating' ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                    <div className="w-10 h-10 border-2 border-[#ffab00]/20 border-t-[#ffab00] rounded-full animate-spin" />
                    <span className="text-[11px] font-medium text-[#555] uppercase tracking-wider">{image.modelName}</span>
                  </div>
                ) : image.status === 'failed' ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
                    <svg className="w-8 h-8 text-red-500/40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <circle cx="12" cy="12" r="10"></circle>
                      <line x1="12" y1="8" x2="12" y2="12"></line>
                      <line x1="12" y1="16" x2="12.01" y2="16"></line>
                    </svg>
                    <span className="text-xs text-red-400">Failed</span>
                    <button onClick={() => deleteImage(image.id)} className="text-[10px] text-[#555] hover:text-white mt-2 cursor-pointer">Remove</button>
                  </div>
                ) : (
                  <>
                    <a 
                      href={image.imageUrl} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      onClick={(e) => { e.preventDefault(); setLightboxImage(image) }}
                      draggable={false}
                    >
                      <img
                        src={image.imageUrl}
                        alt={image.prompt}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                        draggable={false}
                      />
                    </a>
                    
                    {/* Drag hint */}
                    <div className="absolute top-3 left-3 px-2 py-1 rounded bg-black/60 backdrop-blur text-[9px] text-white/70 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                      Drag to use as reference
                    </div>
                    
                    {/* Hover Overlay */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-all duration-200 flex items-end justify-between p-4">
                      <div className="flex gap-2">
                        <button onClick={() => downloadImage(image)} title="Download" className="w-9 h-9 rounded-full bg-white/10 backdrop-blur border border-white/10 flex items-center justify-center text-white hover:bg-white/20 transition-all cursor-pointer">
                          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                        </button>
                        <button onClick={() => setLightboxImage(image)} title="Zoom" className="w-9 h-9 rounded-full bg-white/10 backdrop-blur border border-white/10 flex items-center justify-center text-white hover:bg-white/20 transition-all cursor-pointer">
                          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                        </button>
                        <button onClick={() => reuseImage(image)} title="Reuse" className="w-9 h-9 rounded-full bg-white/10 backdrop-blur border border-white/10 flex items-center justify-center text-white hover:bg-[#ffab00]/80 transition-all cursor-pointer">
                          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 2v6h-6"></path><path d="M3 12a9 9 0 0 1 15-6.7L21 8"></path></svg>
                        </button>
                        <button onClick={() => toggleFavorite(image.id)} title="Favorite" className={`w-9 h-9 rounded-full backdrop-blur border border-white/10 flex items-center justify-center transition-all cursor-pointer ${favorites.has(image.id) ? 'bg-[#ffab00] text-black' : 'bg-white/10 text-white hover:bg-white/20'}`}>
                          <svg className="w-4 h-4" viewBox="0 0 24 24" fill={favorites.has(image.id) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                        </button>
                      </div>
                      <button onClick={() => deleteImage(image.id)} title="Delete" className="w-9 h-9 rounded-full bg-white/10 backdrop-blur border border-white/10 flex items-center justify-center text-white hover:bg-red-500/60 transition-all cursor-pointer">
                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
            
            {generatedImages.length === 0 && [1, 2, 3, 4].map(i => (
              <div key={i} className="bg-[#0a0a0a] rounded-xl aspect-square flex items-center justify-center border border-[#111]">
                <div className="w-10 h-[1px] bg-white/5" />
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Lightbox */}
      {lightboxImage && (
        <div className="fixed inset-0 bg-black/95 z-[2000] flex items-center justify-center p-8 backdrop-blur-xl" onClick={() => setLightboxImage(null)}>
          <div className="max-w-5xl w-full flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
            <img src={lightboxImage.imageUrl} alt={lightboxImage.prompt} className="max-h-[70vh] object-contain rounded-xl shadow-2xl" />
            <div className="mt-6 text-center max-w-2xl">
              <div className="flex items-center justify-center gap-2 mb-3">
                <span className="text-[10px] font-bold text-[#ffab00] uppercase tracking-wider bg-[#ffab00]/10 px-2 py-1 rounded">{lightboxImage.modelName}</span>
                <span className="text-[10px] font-bold text-[#555] uppercase tracking-wider bg-white/5 px-2 py-1 rounded">{lightboxImage.aspectRatio}</span>
              </div>
              <p className="text-white text-base leading-relaxed">{lightboxImage.prompt}</p>
              <div className="flex justify-center gap-3 mt-6">
                <button onClick={() => { reuseImage(lightboxImage); setLightboxImage(null) }} className="px-6 py-2.5 bg-white text-black rounded-lg text-sm font-semibold cursor-pointer hover:opacity-90">Use Prompt</button>
                <button onClick={() => navigator.clipboard.writeText(lightboxImage.prompt)} className="px-6 py-2.5 border border-[#333] text-white rounded-lg text-sm font-semibold cursor-pointer hover:border-white">Copy</button>
                <button onClick={() => downloadImage(lightboxImage)} className="px-6 py-2.5 border border-[#333] text-white rounded-lg text-sm font-semibold cursor-pointer hover:border-white">Download</button>
              </div>
            </div>
          </div>
          <button onClick={() => setLightboxImage(null)} className="absolute top-8 right-8 text-[#555] hover:text-white cursor-pointer">
            <svg className="w-10 h-10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
      )}

      {/* Footer */}
      <footer className="py-16 border-t border-[#111] text-center bg-black relative z-10">
        <span className="text-xl font-bold text-white tracking-tight mb-6 block">WizardGenie</span>
        <div className="flex justify-center gap-8 mb-6">
          <a href="#" className="text-[#555] text-sm hover:text-white transition-colors">About</a>
          <a href="#" className="text-[#555] text-sm hover:text-white transition-colors">Pricing</a>
          <a href="#" className="text-[#555] text-sm hover:text-white transition-colors">Privacy</a>
          <a href="#" className="text-[#555] text-sm hover:text-white transition-colors">Terms</a>
        </div>
        <p className="text-[#333] text-xs">© 2026 WizardGenie. All rights reserved.</p>
      </footer>
    </div>
  )
}
