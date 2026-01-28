// 1 credit = 1 cent
export const CREDITS_PER_DOLLAR = 100

export interface VideoModelParam {
  label: string
  type: 'int' | 'float' | 'enum' | 'bool'
  default: number | boolean | string
  min?: number
  max?: number
  step?: number
  options?: string[]
  description?: string
}

export interface VideoModel {
  id: string
  name: string
  family: string
  supportsTextToVideo: boolean // Can generate from text prompt alone
  supportsImageToVideo: boolean // Can generate from reference image
  aspectRatios?: string[] // Fixed aspect ratios for T2V mode
  params: Record<string, VideoModelParam> // Configurable parameters
  getCredits: (params: VideoCostParams) => number // Calculate credits based on parameters
}

export type { VideoModel as VideoModelType }

export interface VideoCostParams {
  duration?: number // Duration in seconds
  resolution?: string // '480p', '720p', '1080p'
  variant?: string // 'base', 'interpolate'
  withAudio?: boolean
  [key: string]: unknown
}

export const VIDEO_MODELS: VideoModel[] = [
  {
    id: 'kwaivgi/kling-v2.5-turbo-pro',
    name: 'Kling 2.5 Turbo Pro',
    family: 'Kling',
    supportsTextToVideo: true,
    supportsImageToVideo: true,
    aspectRatios: ['16:9', '9:16', '1:1'],
    params: {
      duration: {
        label: 'Duration (seconds)',
        type: 'enum',
        default: 5,
        options: ['5', '10'],
        description: 'Video length in seconds'
      },
      cfg_scale: {
        label: 'CFG Scale',
        type: 'float',
        default: 0.5,
        min: 0,
        max: 1,
        step: 0.1,
        description: 'How closely to follow the prompt'
      },
      negative_prompt: {
        label: 'Negative Prompt',
        type: 'enum',
        default: '',
        options: [''],
        description: 'Things to avoid in the video'
      },
    },
    getCredits: (params) => {
      const duration = Number(params.duration) || 5
      // 7 credits per second + 3 credit buffer (includes +2 markup)
      return Math.ceil(7 * duration) + 3
    },
  },
  {
    id: 'wan-video/wan-2.2-i2v-fast',
    name: 'Wan 2.2 Fast',
    family: 'Wan',
    supportsTextToVideo: false, // Image-to-video only
    supportsImageToVideo: true,
    params: {
      num_frames: {
        label: 'Number of Frames',
        type: 'int',
        default: 81,
        min: 17,
        max: 129,
        step: 8,
        description: 'Total frames (17-129). More frames = longer video'
      },
      fps: {
        label: 'Frames Per Second',
        type: 'int',
        default: 16,
        min: 8,
        max: 24,
        step: 1,
        description: 'Playback speed (8-24 FPS)'
      },
      resolution: {
        label: 'Resolution',
        type: 'enum',
        default: '720p',
        options: ['480p', '720p'],
        description: 'Output video resolution'
      },
      interpolate_output: {
        label: 'Smooth Motion',
        type: 'bool',
        default: false,
        description: 'Generate smoother motion (interpolated frames, costs more)'
      },
    },
    getCredits: (params) => {
      const resolution = (params.resolution as string) ?? '720p'
      const interpolate = params.interpolate_output ?? params.variant === 'interpolate'
      // Per VIDEO pricing (not per second!) + 2 credit markup
      // Base 480p: 5+2=7, Interpolate 480p: 7+2=9
      // Base 720p: 11+2=13, Interpolate 720p: 15+2=17
      if (resolution === '480p') {
        return interpolate ? 9 : 7
      } else {
        return interpolate ? 17 : 13
      }
    },
  },
  {
    id: 'bytedance/seedance-1.5-pro',
    name: 'Seedance 1.5 Pro',
    family: 'Seedance',
    supportsTextToVideo: true,
    supportsImageToVideo: true,
    aspectRatios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', '9:21'],
    params: {
      duration: {
        label: 'Duration (seconds)',
        type: 'int',
        default: 5,
        min: 2,
        max: 12,
        step: 1,
        description: 'Video length (2-12 seconds)'
      },
      with_audio: {
        label: 'Generate Audio',
        type: 'bool',
        default: false,
        description: 'Include AI-generated audio track (costs more)'
      },
    },
    // Note: FPS is fixed at 24, aspect_ratio is only used for T2V (grayed out when image provided)
    getCredits: (params) => {
      const duration = Number(params.duration) || 5
      const withAudio = params.with_audio ?? params.withAudio ?? false
      // With audio: ~5.2 credits/s, Without audio: ~2.6 credits/s + 3 buffer (includes +2 markup)
      const creditsPerSecond = withAudio ? 6 : 3
      return Math.ceil(creditsPerSecond * duration) + 3
    },
  },
]

// Get credits for a video model with its parameters
export function getVideoCredits(modelId: string, params: VideoCostParams = {}): number {
  const model = VIDEO_MODELS.find(m => m.id === modelId)
  if (!model) return 0
  return model.getCredits(params)
}

// Calculate total credits for selected models and batch size
export function calculateVideoCredits(
  selectedModels: string[], 
  batchSize: number, 
  modelParams?: Record<string, Record<string, unknown>>
): number {
  return selectedModels.reduce((total, modelId) => {
    const model = VIDEO_MODELS.find(m => m.id === modelId)
    if (!model) return total
    const params = modelParams?.[modelId] ?? {}
    // Get default value for with_audio from model params, defaulting to false
    const audioDefault = model.params.with_audio?.default === true
    const credits = model.getCredits({
      duration: Number(params.duration) || Number(model.params.duration?.default) || 5,
      resolution: (params.resolution as string) || (model.params.resolution?.default as string) || '720p',
      variant: params.interpolate_output ? 'interpolate' : 'base',
      with_audio: params.with_audio !== undefined ? Boolean(params.with_audio) : audioDefault,
    })
    return total + credits * batchSize
  }, 0)
}

// Legacy alias for backwards compatibility (converts credits to dollars)
export function getVideoCost(modelId: string, params: VideoCostParams = {}): number {
  return getVideoCredits(modelId, params) / CREDITS_PER_DOLLAR
}
