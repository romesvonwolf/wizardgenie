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
        default: '5',
        options: ['5', '10'],
        description: 'Video length (5 or 10 seconds)'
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
      // Using exact Replicate API parameter names
      num_frames: {
        label: 'Number of Frames',
        type: 'int',
        default: 81,
        min: 81,
        max: 121,
        step: 1,
        description: 'Total frames (81-121). More frames = longer video'
      },
      frames_per_second: {
        label: 'Frames Per Second',
        type: 'int',
        default: 16,
        min: 5,
        max: 30,
        step: 1,
        description: 'Playback speed (5-30 FPS)'
      },
      resolution: {
        label: 'Resolution',
        type: 'enum',
        default: '720p',
        options: ['480p', '720p'],
        description: 'Output video resolution'
      },
      interpolate_output: {
        label: 'Smooth Motion (Interpolate)',
        type: 'bool',
        default: false,
        description: 'Generate smoother motion with interpolated frames (costs more)'
      },
      disable_safety_checker: {
        label: 'Disable Safety Filter',
        type: 'bool',
        default: true,
        description: 'Disable content safety filter (unfiltered mode)'
      },
    },
    // Pricing scales with frame count (more frames = more GPU work = more cost)
    // Base prices at 81 frames: 480p=$0.05, 480p-interp=$0.065, 720p=$0.11, 720p-interp=$0.145
    // Scale linearly with frame count from there
    getCredits: (params) => {
      const numFrames = Number(params.num_frames) || 81
      const resolution = (params.resolution as string) ?? '720p'
      const interpolate = Boolean(params.interpolate_output)
      
      // Base credits at 81 frames (the minimum)
      let baseCredits: number
      if (resolution === '480p') {
        baseCredits = interpolate ? 10 : 8  // $0.065 + buffer = 10, $0.05 + buffer = 8
      } else {
        baseCredits = interpolate ? 18 : 14 // $0.145 + buffer = 18, $0.11 + buffer = 14
      }
      
      // Scale based on frame count (81 is baseline)
      const frameMultiplier = numFrames / 81
      return Math.ceil(baseCredits * frameMultiplier)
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

// Calculate estimated video duration for a model
export function getVideoDuration(modelId: string, params: Record<string, unknown> = {}): number {
  const model = VIDEO_MODELS.find(m => m.id === modelId)
  if (!model) return 0
  
  // For WAN models, duration = num_frames / frames_per_second
  if (model.params.num_frames && model.params.frames_per_second) {
    const numFrames = Number(params.num_frames) || Number(model.params.num_frames.default) || 81
    const fps = Number(params.frames_per_second) || Number(model.params.frames_per_second.default) || 16
    return numFrames / fps
  }
  
  // For other models, use direct duration parameter
  return Number(params.duration) || Number(model.params.duration?.default) || 5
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
    
    // Get default values from model params
    const audioDefault = model.params.with_audio?.default === true
    const numFramesDefault = Number(model.params.num_frames?.default) || 81
    const fpsDefault = Number(model.params.frames_per_second?.default) || 16
    const resolutionDefault = (model.params.resolution?.default as string) || '720p'
    
    const credits = model.getCredits({
      duration: Number(params.duration) || Number(model.params.duration?.default) || 5,
      resolution: (params.resolution as string) || resolutionDefault,
      variant: params.interpolate_output ? 'interpolate' : 'base',
      with_audio: params.with_audio !== undefined ? Boolean(params.with_audio) : audioDefault,
      num_frames: Number(params.num_frames) || numFramesDefault,
      frames_per_second: Number(params.frames_per_second) || fpsDefault,
      disable_safety_checker: params.disable_safety_checker !== undefined 
        ? Boolean(params.disable_safety_checker) 
        : model.params.disable_safety_checker?.default === true,
    })
    return total + credits * batchSize
  }, 0)
}

// Legacy alias for backwards compatibility (converts credits to dollars)
export function getVideoCost(modelId: string, params: VideoCostParams = {}): number {
  return getVideoCredits(modelId, params) / CREDITS_PER_DOLLAR
}
