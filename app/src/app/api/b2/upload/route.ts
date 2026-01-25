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

export async function POST(request: NextRequest) {
  try {
    const { imageUrl, userId, generationId, modelKey } = await request.json()

    if (!imageUrl || !userId || !generationId || !modelKey) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    if (!B2_ENDPOINT || !B2_REGION || !B2_KEY_ID || !B2_APP_KEY || !B2_BUCKET_NAME) {
      return NextResponse.json({ error: 'Backblaze B2 is not configured' }, { status: 500 })
    }

    const response = await fetch(imageUrl)
    if (!response.ok) {
      return NextResponse.json({ error: 'Failed to download source image' }, { status: 400 })
    }

    const contentType = response.headers.get('content-type') || 'image/png'
    const arrayBuffer = await response.arrayBuffer()
    const body = Buffer.from(arrayBuffer)

    const extension = contentType.includes('jpeg') ? 'jpg' : contentType.includes('webp') ? 'webp' : 'png'
    const key = `generations/${userId}/${generationId}.${extension}`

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
        ContentType: contentType,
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

