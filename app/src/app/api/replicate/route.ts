import { NextRequest, NextResponse } from 'next/server'

const REPLICATE_API_URL = 'https://api.replicate.com/v1'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { action, model, input, pollUrl } = body
    
    const apiKey = process.env.REPLICATE_API_TOKEN
    
    if (!apiKey) {
      return NextResponse.json(
        { error: 'Replicate API key not configured' },
        { status: 500 }
      )
    }

    const headers = {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    }

    // CREATE: Start a new prediction
    if (action === 'create') {
      if (!model || !input) {
        return NextResponse.json(
          { error: 'Model and input required' },
          { status: 400 }
        )
      }

      console.log(`[Replicate] Creating prediction for model: ${model}`)
      console.log(`[Replicate] Input:`, JSON.stringify(input, null, 2))

      const response = await fetch(`${REPLICATE_API_URL}/models/${model}/predictions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ input }),
      })

      const data = await response.json()

      if (!response.ok) {
        console.error(`[Replicate] Error:`, data)
        return NextResponse.json(
          { error: data.detail || 'Failed to create prediction' },
          { status: response.status }
        )
      }

      console.log(`[Replicate] Prediction created: ${data.id}`)
      return NextResponse.json(data)
    }

    // POLL: Check prediction status
    if (action === 'poll') {
      if (!pollUrl) {
        return NextResponse.json(
          { error: 'Poll URL required' },
          { status: 400 }
        )
      }

      const response = await fetch(pollUrl, {
        method: 'GET',
        headers,
      })

      const data = await response.json()

      if (!response.ok) {
        console.error(`[Replicate] Poll error:`, data)
        return NextResponse.json(
          { error: data.detail || 'Failed to poll prediction' },
          { status: response.status }
        )
      }

      // Log FULL response when prediction completes to see all available fields
      if (data.status === 'succeeded') {
        console.log(`[Replicate] Prediction completed - FULL RESPONSE:`, JSON.stringify(data, null, 2))
        if (data.metrics) {
          console.log(`[Replicate] Metrics:`, JSON.stringify(data.metrics, null, 2))
        }
      }

      return NextResponse.json(data)
    }

    // LIST: List recent predictions (to check for cost data)
    if (action === 'list') {
      const response = await fetch(`${REPLICATE_API_URL}/predictions`, {
        method: 'GET',
        headers,
      })

      const data = await response.json()

      if (!response.ok) {
        console.error(`[Replicate] List predictions error:`, data)
        return NextResponse.json(
          { error: data.detail || 'Failed to list predictions' },
          { status: response.status }
        )
      }

      // Log the first prediction to see all available fields
      if (data.results && data.results.length > 0) {
        console.log(`[Replicate] First prediction from list:`, JSON.stringify(data.results[0], null, 2))
      }

      return NextResponse.json(data)
    }

    // GET: Get a specific prediction by ID (to check for cost data)
    if (action === 'get') {
      const { predictionId } = body
      if (!predictionId) {
        return NextResponse.json(
          { error: 'Prediction ID required' },
          { status: 400 }
        )
      }

      const response = await fetch(`${REPLICATE_API_URL}/predictions/${predictionId}`, {
        method: 'GET',
        headers,
      })

      const data = await response.json()

      if (!response.ok) {
        console.error(`[Replicate] Get prediction error:`, data)
        return NextResponse.json(
          { error: data.detail || 'Failed to get prediction' },
          { status: response.status }
        )
      }

      console.log(`[Replicate] Get prediction response:`, JSON.stringify(data, null, 2))
      return NextResponse.json(data)
    }

    // UPLOAD: Upload file to Replicate Files API
    if (action === 'upload') {
      const { fileData, filename, contentType } = body

      if (!fileData) {
        return NextResponse.json(
          { error: 'File data required' },
          { status: 400 }
        )
      }

      // Convert base64 to buffer
      const base64Data = fileData.split(',')[1] || fileData
      const buffer = Buffer.from(base64Data, 'base64')

      // Create form data
      const formData = new FormData()
      formData.append('content', new Blob([buffer], { type: contentType || 'image/jpeg' }), filename || 'image.jpg')

      const response = await fetch(`${REPLICATE_API_URL}/files`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
        },
        body: formData,
      })

      const data = await response.json()

      console.log(`[Replicate] Upload response:`, JSON.stringify(data, null, 2))

      if (!response.ok) {
        console.error(`[Replicate] Upload error:`, data)
        return NextResponse.json(
          { error: data.detail || 'Failed to upload file' },
          { status: response.status }
        )
      }

      // Use the API URL directly - Replicate will handle auth internally
      // The urls.get is the correct URL to use in predictions
      const publicUrl = data.urls?.get || `https://api.replicate.com/v1/files/${data.id}/content`
      
      console.log(`[Replicate] File uploaded, using URL: ${publicUrl}`)
      
      return NextResponse.json({
        ...data,
        publicUrl,
      })
    }

    return NextResponse.json(
      { error: 'Invalid action. Use: create, poll, or upload' },
      { status: 400 }
    )

  } catch (error) {
    console.error('[Replicate] Server error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// Handle OPTIONS for CORS
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  })
}

