'use client'

import { useState } from 'react'

const aspectRatios = [
  { label: '1:1', value: '1:1' },
  { label: '9:16', value: '9:16' },
  { label: '16:9', value: '16:9' },
  { label: '3:2', value: '3:2' },
]

const models = [
  { id: 'flux-pro', name: 'Flux Pro 1.1' },
  { id: 'flux-dev', name: 'Flux Dev' },
  { id: 'sdxl', name: 'Stable Diffusion XL' },
  { id: 'dalle3', name: 'DALL·E 3' },
]

export default function GeneratePage() {
  const [prompt, setPrompt] = useState('')
  const [selectedModel, setSelectedModel] = useState('flux-pro')
  const [aspectRatio, setAspectRatio] = useState('16:9')
  const [imageCount, setImageCount] = useState(4)
  const [isGenerating, setIsGenerating] = useState(false)
  const [generatedImages, setGeneratedImages] = useState<string[]>([])

  const handleGenerate = async () => {
    if (!prompt.trim()) return
    
    setIsGenerating(true)
    // TODO: Implement actual generation with Replicate API
    // For now, simulate with placeholder images
    await new Promise(resolve => setTimeout(resolve, 2000))
    
    setGeneratedImages([
      'https://images.unsplash.com/photo-1614730321146-b6fa6a46bcb4?w=800&q=80',
      'https://images.unsplash.com/photo-1506318137071-a8e063b4bec0?w=800&q=80',
      'https://images.unsplash.com/photo-1462331940025-496dfbfc7564?w=800&q=80',
      'https://images.unsplash.com/photo-1419242902214-272b3f66ee7a?w=800&q=80',
    ].slice(0, imageCount))
    
    setIsGenerating(false)
  }

  return (
    <div className="min-h-screen">
      {/* Subtle glow */}
      <div className="fixed top-0 right-0 w-[600px] h-[600px] bg-[radial-gradient(circle,rgba(255,171,0,0.05)_0%,transparent_70%)] pointer-events-none" />

      <div className="max-w-6xl mx-auto px-6 py-12">
        {/* Hero section */}
        <div className="text-center mb-12">
          <h1 className="text-4xl md:text-5xl font-semibold text-white tracking-tight mb-4">
            Create the universe.
          </h1>
          <p className="text-gray-500 text-lg">
            High-fidelity generative tools for the next frontier of human creativity.
          </p>
        </div>

        {/* Prompt input */}
        <div className="max-w-3xl mx-auto mb-12">
          <div className="bg-[#0a0a0a] border border-gray-800 rounded-3xl p-6 transition-all focus-within:border-[#ffab00] focus-within:shadow-[0_0_30px_rgba(255,171,0,0.1)]">
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Imagine something impossible..."
              className="w-full bg-transparent text-white text-lg resize-none outline-none placeholder:text-gray-700 min-h-[100px]"
            />
            
            {/* Controls */}
            <div className="flex flex-wrap items-center justify-between gap-4 mt-6 pt-6 border-t border-gray-800/50">
              <div className="flex flex-wrap items-center gap-3">
                {/* Model selector */}
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="bg-transparent border border-gray-800 text-gray-400 text-sm px-3 py-1.5 rounded-full cursor-pointer hover:border-gray-600 transition-colors outline-none"
                >
                  {models.map((model) => (
                    <option key={model.id} value={model.id} className="bg-black">
                      {model.name}
                    </option>
                  ))}
                </select>

                {/* Aspect ratio */}
                <div className="flex items-center gap-1">
                  {aspectRatios.map((ratio) => (
                    <button
                      key={ratio.value}
                      onClick={() => setAspectRatio(ratio.value)}
                      className={`px-3 py-1.5 text-sm rounded-full transition-all ${
                        aspectRatio === ratio.value
                          ? 'bg-white/10 text-white'
                          : 'text-gray-500 hover:text-gray-300'
                      }`}
                    >
                      {ratio.label}
                    </button>
                  ))}
                </div>

                {/* Image count */}
                <select
                  value={imageCount}
                  onChange={(e) => setImageCount(Number(e.target.value))}
                  className="bg-transparent border border-gray-800 text-gray-400 text-sm px-3 py-1.5 rounded-full cursor-pointer hover:border-gray-600 transition-colors outline-none"
                >
                  {[1, 2, 3, 4].map((count) => (
                    <option key={count} value={count} className="bg-black">
                      {count} {count === 1 ? 'image' : 'images'}
                    </option>
                  ))}
                </select>
              </div>

              {/* Generate button */}
              <button
                onClick={handleGenerate}
                disabled={!prompt.trim() || isGenerating}
                className="bg-white text-black px-6 py-3 rounded-full font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {isGenerating ? (
                  <>
                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    Generating...
                  </>
                ) : (
                  'Generate Image'
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Generated images grid */}
        {generatedImages.length > 0 && (
          <div className="max-w-5xl mx-auto">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-medium text-white">Recent generations</h2>
              <div className="flex items-center gap-3">
                <button className="text-sm text-gray-500 hover:text-white transition-colors px-3 py-1.5 border border-gray-800 rounded-full">
                  Download All
                </button>
                <button className="text-sm text-gray-500 hover:text-white transition-colors px-3 py-1.5 border border-gray-800 rounded-full">
                  View History
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {generatedImages.map((src, index) => (
                <div
                  key={index}
                  className="group relative aspect-square bg-[#0a0a0a] rounded-xl overflow-hidden cursor-pointer"
                >
                  <img
                    src={src}
                    alt={`Generated ${index + 1}`}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  {/* Overlay */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-4">
                    <div className="flex gap-2">
                      <button className="w-10 h-10 rounded-full bg-white/10 backdrop-blur-sm border border-white/10 flex items-center justify-center text-white hover:bg-white/20 transition-colors">
                        📥
                      </button>
                      <button className="w-10 h-10 rounded-full bg-white/10 backdrop-blur-sm border border-white/10 flex items-center justify-center text-white hover:bg-white/20 transition-colors">
                        🔍
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Empty state */}
        {generatedImages.length === 0 && !isGenerating && (
          <div className="text-center py-20">
            <p className="text-gray-600 text-lg">
              Enter a prompt above to generate your first image
            </p>
          </div>
        )}

        {/* Loading state */}
        {isGenerating && generatedImages.length === 0 && (
          <div className="max-w-5xl mx-auto">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: imageCount }).map((_, index) => (
                <div
                  key={index}
                  className="aspect-square bg-[#0a0a0a] rounded-xl overflow-hidden animate-pulse"
                >
                  <div className="w-full h-full bg-gradient-to-br from-gray-900 to-gray-800" />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

