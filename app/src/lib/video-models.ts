// 1 credit = 1 cent
export const CREDITS_PER_DOLLAR = 100

export interface VideoModel {
  id: string
  name: string
  family: string
  creditsPerSecond?: number // For per-second pricing models
  creditsPerVideo?: number // For flat per-video pricing models
  getCredits?: (params: VideoCostParams) => number // Calculate credits based on parameters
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
    creditsPerSecond: 8, // 7 credits/sec + buffer
    getCredits: (params) => {
      const duration = params.duration ?? 5
      // 7 credits per second + 1 credit buffer
      return Math.ceil(7 * duration) + 1
    },
  },
  {
    id: 'wan-video/wan-2.5-i2v',
    name: 'Wan 2.5 I2V',
    family: 'Wan',
    creditsPerSecond: 11, // Default for 720p
    getCredits: (params) => {
      const duration = params.duration ?? 5
      const resolution = params.resolution ?? '720p'
      // 480p: 5 credits/s, 720p: 10 credits/s, 1080p: 15 credits/s + buffer
      let creditsPerSecond = 10
      switch (resolution) {
        case '480p': creditsPerSecond = 5; break
        case '720p': creditsPerSecond = 10; break
        case '1080p': creditsPerSecond = 15; break
      }
      return Math.ceil(creditsPerSecond * duration) + 1
    },
  },
  {
    id: 'wan-video/wan-2.2-i2v-fast',
    name: 'Wan 2.2 I2V Fast',
    family: 'Wan',
    creditsPerVideo: 12, // Default for Base 720p
    getCredits: (params) => {
      const resolution = params.resolution ?? '720p'
      const variant = params.variant ?? 'base'
      // Per VIDEO pricing (not per second!)
      // Base 480p: 5, Interpolate 480p: 7
      // Base 720p: 11, Interpolate 720p: 15 + buffer
      if (resolution === '480p') {
        return variant === 'interpolate' ? 8 : 6
      } else {
        return variant === 'interpolate' ? 16 : 12
      }
    },
  },
  {
    id: 'bytedance/seedance-1.5-pro',
    name: 'Seedance 1.5 Pro',
    family: 'Seedance',
    creditsPerSecond: 6, // Default for with_audio
    getCredits: (params) => {
      const duration = params.duration ?? 5
      const withAudio = params.withAudio ?? true
      // With audio: ~5.2 credits/s, Without audio: ~2.6 credits/s + buffer
      const creditsPerSecond = withAudio ? 6 : 3
      return Math.ceil(creditsPerSecond * duration) + 1
    },
  },
]

// Get credits for a video model with its parameters
export function getVideoCredits(modelId: string, params: VideoCostParams = {}): number {
  const model = VIDEO_MODELS.find(m => m.id === modelId)
  if (!model) return 0
  if (model.getCredits) return model.getCredits(params)
  if (model.creditsPerSecond) return model.creditsPerSecond * (params.duration ?? 5)
  if (model.creditsPerVideo) return model.creditsPerVideo
  return 0
}

// Legacy alias for backwards compatibility (converts credits to dollars)
export function getVideoCost(modelId: string, params: VideoCostParams = {}): number {
  return getVideoCredits(modelId, params) / CREDITS_PER_DOLLAR
}
