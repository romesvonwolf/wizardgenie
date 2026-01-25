export interface VideoModel {
  id: string
  name: string
  family: string
  cost?: number | null
}

export const VIDEO_MODELS: VideoModel[] = [
  { id: 'kwaivgi/kling-v2.5-turbo-pro', name: 'Kling 2.5 Turbo Pro', family: 'Kling', cost: null },
  { id: 'wan-video/wan-2.5-i2v', name: 'Wan 2.5 I2V', family: 'Wan', cost: null },
  { id: 'wan-video/wan-2.2-i2v-fast', name: 'Wan 2.2 I2V Fast', family: 'Wan', cost: null },
  { id: 'bytedance/seedance-1.5-pro', name: 'Seedance 1.5 Pro', family: 'Seedance', cost: null },
]

