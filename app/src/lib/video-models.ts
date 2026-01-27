export interface VideoModel {
  id: string
  name: string
  family: string
  costPerSecond?: number // For per-second pricing models
  costPerVideo?: number // For flat per-video pricing models
  getCost?: (params: VideoCostParams) => number // Calculate cost based on parameters
}

export interface VideoCostParams {
  duration?: number // Duration in seconds
  resolution?: string // '480p', '720p', '1080p'
  variant?: string // 'base', 'interpolate'
  withAudio?: boolean
}

export const VIDEO_MODELS: VideoModel[] = [
  {
    id: 'kwaivgi/kling-v2.5-turbo-pro',
    name: 'Kling 2.5 Turbo Pro',
    family: 'Kling',
    costPerSecond: 0.08, // $0.07/sec + buffer, rounded up
    getCost: (params) => {
      const duration = params.duration ?? 5
      return Math.ceil((0.07 * duration + 0.01) * 100) / 100
    },
  },
  {
    id: 'wan-video/wan-2.5-i2v',
    name: 'Wan 2.5 I2V',
    family: 'Wan',
    costPerSecond: 0.11, // Default for 720p
    getCost: (params) => {
      const duration = params.duration ?? 5
      const resolution = params.resolution ?? '720p'
      // 480p: $0.05/s, 720p: $0.10/s, 1080p: $0.15/s + buffer
      let ratePerSecond = 0.10
      switch (resolution) {
        case '480p': ratePerSecond = 0.05; break
        case '720p': ratePerSecond = 0.10; break
        case '1080p': ratePerSecond = 0.15; break
      }
      return Math.ceil((ratePerSecond * duration + 0.01) * 100) / 100
    },
  },
  {
    id: 'wan-video/wan-2.2-i2v-fast',
    name: 'Wan 2.2 I2V Fast',
    family: 'Wan',
    costPerVideo: 0.12, // Default for Base 720p
    getCost: (params) => {
      const resolution = params.resolution ?? '720p'
      const variant = params.variant ?? 'base'
      // Per VIDEO pricing (not per second!)
      // Base 480p: $0.05, Interpolate 480p: $0.065
      // Base 720p: $0.11, Interpolate 720p: $0.145 + buffer
      if (resolution === '480p') {
        return variant === 'interpolate' ? 0.08 : 0.06
      } else {
        return variant === 'interpolate' ? 0.16 : 0.12
      }
    },
  },
  {
    id: 'bytedance/seedance-1.5-pro',
    name: 'Seedance 1.5 Pro',
    family: 'Seedance',
    costPerSecond: 0.06, // Default for with_audio
    getCost: (params) => {
      const duration = params.duration ?? 5
      const withAudio = params.withAudio ?? true
      // With audio: $0.052/s, Without audio: $0.026/s + buffer
      const ratePerSecond = withAudio ? 0.052 : 0.026
      return Math.ceil((ratePerSecond * duration + 0.01) * 100) / 100
    },
  },
]

// Get cost for a video model with its parameters
export function getVideoCost(modelId: string, params: VideoCostParams = {}): number {
  const model = VIDEO_MODELS.find(m => m.id === modelId)
  if (!model) return 0
  if (model.getCost) return model.getCost(params)
  if (model.costPerSecond) return model.costPerSecond * (params.duration ?? 5)
  if (model.costPerVideo) return model.costPerVideo
  return 0
}

