import { NextRequest, NextResponse } from 'next/server'
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'

const B2_ENDPOINT = process.env.B2_ENDPOINT
const B2_REGION = process.env.B2_REGION
const B2_KEY_ID = process.env.B2_KEY_ID
const B2_APP_KEY = process.env.B2_APP_KEY
const B2_BUCKET_NAME = process.env.B2_BUCKET_NAME

function getPublicUrl(key: string) {
  if (!B2_BUCKET_NAME || !B2_REGION) return null
  return `https://${B2_BUCKET_NAME}.s3.${B2_REGION}.backblazeb2.com/${key}`
}

function getExtension(contentType: string, fallback: string) {
  if (contentType.includes('jpeg')) return 'jpg'
  if (contentType.includes('png')) return 'png'
  if (contentType.includes('webp')) return 'webp'
  if (contentType.includes('gif')) return 'gif'
  if (contentType.includes('mp4')) return 'mp4'
  if (contentType.includes('quicktime')) return 'mov'
  return fallback
}

export async function POST(request: NextRequest) {
  try {
    const { imageUrl, fileData, contentType, filename, userId, generationId, keyPrefix } = await request.json()

    if ((!imageUrl && !fileData) || !userId || !generationId) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    if (!B2_ENDPOINT || !B2_REGION || !B2_KEY_ID || !B2_APP_KEY || !B2_BUCKET_NAME) {
      return NextResponse.json({ error: 'Backblaze B2 is not configured' }, { status: 500 })
    }

    let body: Buffer
    let detectedContentType = contentType || 'application/octet-stream'

    if (fileData) {
      const base64Data = fileData.split(',')[1] || fileData
      body = Buffer.from(base64Data, 'base64')
      if (!contentType && fileData.startsWith('data:')) {
        detectedContentType = fileData.split(';')[0].replace('data:', '') || detectedContentType
      }
    } else {
      const response = await fetch(imageUrl)
      if (!response.ok) {
        return NextResponse.json({ error: 'Failed to download source image' }, { status: 400 })
      }
      detectedContentType = response.headers.get('content-type') || detectedContentType
      const arrayBuffer = await response.arrayBuffer()
      body = Buffer.from(arrayBuffer)
    }

    const extension = getExtension(detectedContentType, 'bin')
    const prefix = keyPrefix || 'generations'
    const safeName = filename ? filename.replace(/[^a-zA-Z0-9._-]/g, '-') : `${generationId}.${extension}`
    const key = `${prefix}/${userId}/${safeName}`

    const client = new S3Client({
      region: B2_REGION,
      endpoint: B2_ENDPOINT,
      credentials: {
        accessKeyId: B2_KEY_ID,
        secretAccessKey: B2_APP_KEY,
      },
      forcePathStyle: false,
    })

    await client.send(
      new PutObjectCommand({
        Bucket: B2_BUCKET_NAME,
        Key: key,
        Body: body,
        ContentType: detectedContentType,
        ACL: 'public-read',
      })
    )

    const publicUrl = getPublicUrl(key)

    return NextResponse.json({
      key,
      publicUrl,
    })
  } catch (error) {
    console.error('[B2 Upload] Error:', error)
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 })
  }
}

