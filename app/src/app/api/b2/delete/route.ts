import { NextRequest, NextResponse } from 'next/server'
import { S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3'

const B2_ENDPOINT = process.env.B2_ENDPOINT
const B2_REGION = process.env.B2_REGION
const B2_KEY_ID = process.env.B2_KEY_ID
const B2_APP_KEY = process.env.B2_APP_KEY
const B2_BUCKET_NAME = process.env.B2_BUCKET_NAME

export async function POST(request: NextRequest) {
  try {
    const { key } = await request.json()

    if (!key) {
      return NextResponse.json({ error: 'Missing key' }, { status: 400 })
    }

    if (!B2_ENDPOINT || !B2_REGION || !B2_KEY_ID || !B2_APP_KEY || !B2_BUCKET_NAME) {
      return NextResponse.json({ error: 'Backblaze B2 is not configured' }, { status: 500 })
    }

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
      new DeleteObjectCommand({
        Bucket: B2_BUCKET_NAME,
        Key: key,
      })
    )

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[B2 Delete] Error:', error)
    return NextResponse.json({ error: 'Delete failed' }, { status: 500 })
  }
}

