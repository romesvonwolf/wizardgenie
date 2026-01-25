// Image Generation Models Registry

export interface ModelRefImages {
  max: number
  param: string
  format: 'single' | 'array' | 'single_or_array'
  transport: 'data_url' | 'url' | 'replicate_url'
}

export interface ModelParam {
  label: string
  type: 'int' | 'float' | 'bool' | 'enum'
  default: number | boolean | string
  min?: number
  max?: number
  step?: number
  options?: string[]
  description?: string
}

export interface ImageModel {
  id: string
  name: string
  family: string
  cost: number
  quality?: string
  aspectRatios: string[]
  refImages?: ModelRefImages
  params: Record<string, ModelParam>
  buildPayload: (prompt: string, aspect: string, params: Record<string, unknown>) => Record<string, unknown>
}

// Aspect Ratio definitions
export const ASPECT_RATIOS: Record<string, { dims: string; standard: boolean }> = {
  '16:9': { dims: '1344×1024', standard: true },
  '1:1': { dims: '1024×1024', standard: true },
  '9:16': { dims: '1024×1344', standard: true },
  '21:9': { dims: '1536×1024', standard: true },
  '4:3': { dims: '1152×1024', standard: true },
  '3:2': { dims: '1152×768', standard: false }, // GPT Image only
  '2:3': { dims: '768×1152', standard: false }, // GPT Image only
}

// Model definitions
export const IMAGE_MODELS: Record<string, ImageModel> = {
  'flux-2-pro': {
    id: 'black-forest-labs/flux-2-pro',
    name: 'Flux 2 Pro',
    family: 'Flux',
    cost: 0.04,
    aspectRatios: ['16:9', '1:1', '9:16', '21:9', '4:3'],
    refImages: { max: 8, param: 'input_images', format: 'array', transport: 'data_url' },
    params: {
      safety_tolerance: { label: 'Safety (1=strict, 5=off)', type: 'int', default: 5, min: 1, max: 5 },
      prompt_upsampling: { label: 'Prompt Upsampling', type: 'bool', default: false },
      output_quality: { label: 'Output Quality', type: 'int', default: 100, min: 1, max: 100 },
    },
    buildPayload: (prompt, aspect, params) => ({
      prompt,
      aspect_ratio: aspect,
      safety_tolerance: params.safety_tolerance ?? 5,
      prompt_upsampling: params.prompt_upsampling ?? false,
      output_quality: params.output_quality ?? 100,
    }),
  },

  'flux-1.1-pro': {
    id: 'black-forest-labs/flux-1.1-pro',
    name: 'Flux 1.1 Pro',
    family: 'Flux',
    cost: 0.04,
    aspectRatios: ['16:9', '1:1', '9:16', '21:9', '4:3'],
    refImages: { max: 1, param: 'image_prompt', format: 'single', transport: 'data_url' },
    params: {
      safety_tolerance: { label: 'Safety (1=strict, 6=off)', type: 'int', default: 6, min: 1, max: 6 },
      prompt_upsampling: { label: 'Prompt Upsampling', type: 'bool', default: false },
      output_quality: { label: 'Output Quality', type: 'int', default: 100, min: 1, max: 100 },
    },
    buildPayload: (prompt, aspect, params) => ({
      prompt,
      aspect_ratio: aspect,
      safety_tolerance: params.safety_tolerance ?? 6,
      prompt_upsampling: params.prompt_upsampling ?? false,
      output_quality: params.output_quality ?? 100,
    }),
  },

  'seedream-4.5': {
    id: 'bytedance/seedream-4.5',
    name: 'Seedream 4.5',
    family: 'Seedream',
    cost: 0.04,
    aspectRatios: ['16:9', '1:1', '9:16', '21:9', '4:3'],
    refImages: { max: 14, param: 'image_input', format: 'array', transport: 'data_url' },
    params: {
      guidance_scale: { label: 'Guidance', type: 'float', default: 5.0, min: 1.0, max: 10.0, step: 0.5 },
      num_inference_steps: { label: 'Steps', type: 'int', default: 25, min: 1, max: 50 },
      size: { label: 'Size', type: 'enum', default: '2K', options: ['2K', '4K'] },
    },
    buildPayload: (prompt, aspect, params) => ({
      prompt,
      aspect_ratio: aspect,
      guidance_scale: params.guidance_scale ?? 5.0,
      num_inference_steps: params.num_inference_steps ?? 25,
      size: params.size ?? '2K',
    }),
  },

  'seedream-4': {
    id: 'bytedance/seedream-4',
    name: 'Seedream 4',
    family: 'Seedream',
    cost: 0.03,
    aspectRatios: ['16:9', '1:1', '9:16', '21:9', '4:3'],
    refImages: { max: 10, param: 'image_input', format: 'array', transport: 'data_url' },
    params: {
      guidance_scale: { label: 'Guidance', type: 'float', default: 5.0, min: 1.0, max: 10.0, step: 0.5 },
      num_inference_steps: { label: 'Steps', type: 'int', default: 25, min: 1, max: 50 },
      size: { label: 'Size', type: 'enum', default: '4K', options: ['1K', '2K', '4K'] },
    },
    buildPayload: (prompt, aspect, params) => ({
      prompt,
      aspect_ratio: aspect,
      guidance_scale: params.guidance_scale ?? 5.0,
      num_inference_steps: params.num_inference_steps ?? 25,
      size: params.size ?? '4K',
    }),
  },

  'nano-banana': {
    id: 'google/nano-banana',
    name: 'Nano Banana',
    family: 'Nano Banana',
    cost: 0.04,
    aspectRatios: ['16:9', '1:1', '9:16', '21:9', '4:3'],
    refImages: { max: 3, param: 'image_input', format: 'array', transport: 'data_url' },
    params: {
      disable_safety_checker: { label: 'Disable Safety', type: 'bool', default: false },
    },
    buildPayload: (prompt, aspect, params) => ({
      prompt,
      aspect_ratio: aspect,
      disable_safety_checker: params.disable_safety_checker ?? false,
    }),
  },

  'nano-banana-pro': {
    id: 'google/nano-banana-pro',
    name: 'Nano Banana Pro',
    family: 'Nano Banana',
    cost: 0.15,
    aspectRatios: ['16:9', '1:1', '9:16', '21:9', '4:3'],
    refImages: { max: 14, param: 'image_input', format: 'array', transport: 'data_url' },
    params: {
      resolution: { label: 'Resolution', type: 'enum', default: '2K', options: ['1K', '2K', '4K'] },
      safety_filter_level: {
        label: 'Safety Filter',
        type: 'enum',
        default: 'block_only_high',
        options: ['block_low_and_above', 'block_medium_and_above', 'block_only_high', 'block_none'],
      },
    },
    buildPayload: (prompt, aspect, params) => ({
      prompt,
      aspect_ratio: aspect,
      resolution: params.resolution ?? '2K',
      safety_filter_level: params.safety_filter_level ?? 'block_only_high',
    }),
  },

  'gpt-image-1.5': {
    id: 'openai/gpt-image-1.5',
    name: 'GPT Image 1.5',
    family: 'OpenAI',
    cost: 0.05,
    aspectRatios: ['1:1', '3:2', '2:3'], // Limited aspect ratios
    refImages: { max: 4, param: 'input_images', format: 'array', transport: 'data_url' },
    params: {
      quality: { label: 'Quality', type: 'enum', default: 'medium', options: ['low', 'medium', 'high', 'auto'] },
      input_fidelity: { label: 'Input Fidelity', type: 'enum', default: 'high', options: ['low', 'high'] },
      background: { label: 'Background', type: 'enum', default: 'opaque', options: ['auto', 'transparent', 'opaque'] },
      moderation: { label: 'Moderation', type: 'enum', default: 'low', options: ['auto', 'low'] },
    },
    buildPayload: (prompt, aspect, params) => ({
      prompt,
      aspect_ratio: aspect,
      quality: params.quality ?? 'medium',
      input_fidelity: params.input_fidelity ?? 'high',
      background: params.background ?? 'opaque',
      moderation: params.moderation ?? 'low',
    }),
  },
}

// Model display order
export const MODEL_ORDER = [
  'flux-2-pro',
  'flux-1.1-pro',
  'seedream-4.5',
  'seedream-4',
  'nano-banana',
  'nano-banana-pro',
  'gpt-image-1.5',
]

// Get standard aspect ratios (supported by most models)
export const STANDARD_ASPECTS = Object.entries(ASPECT_RATIOS)
  .filter(([, v]) => v.standard)
  .map(([k]) => k)

// Check if aspect ratio is compatible with a model
export function isAspectCompatible(modelKey: string, aspect: string): boolean {
  const model = IMAGE_MODELS[modelKey]
  return model ? model.aspectRatios.includes(aspect) : false
}

// Calculate total cost for selected models and batch size
export function calculateCost(selectedModels: string[], batchSize: number): number {
  return selectedModels.reduce((total, modelKey) => {
    const model = IMAGE_MODELS[modelKey]
    return total + (model ? model.cost * batchSize : 0)
  }, 0)
}

// Get max reference images across selected models
export function getMaxRefImages(selectedModels: string[]): number {
  if (selectedModels.length === 0) return 0
  return Math.min(
    ...selectedModels.map((key) => {
      const model = IMAGE_MODELS[key]
      return model?.refImages?.max ?? 0
    })
  )
}

