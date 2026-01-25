import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const model = searchParams.get('model')

    if (!model) {
      return NextResponse.json({ error: 'Model is required' }, { status: 400 })
    }

    const apiKey = process.env.REPLICATE_API_TOKEN
    if (!apiKey) {
      return NextResponse.json({ error: 'Replicate API key not configured' }, { status: 500 })
    }

    const res = await fetch(`https://api.replicate.com/v1/models/${model}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    })

    if (!res.ok) {
      return NextResponse.json({ error: `Replicate API error (${res.status})` }, { status: res.status })
    }

    const data = await res.json()
    const version = data.latest_version
    const inputProps = version?.openapi_schema?.components?.schemas?.Input?.properties || {}
    const inputs = Object.entries(inputProps).map(([key, schema]: any) => ({
      key,
      title: schema?.title ?? key,
      type: schema?.type ?? null,
      enum: schema?.enum ?? null,
      default: schema?.default ?? null,
      minimum: schema?.minimum ?? null,
      maximum: schema?.maximum ?? null,
      description: schema?.description ?? null,
    }))

    const refs = Object.entries(inputProps).filter(([key]) =>
      /image|images|input_image|image_input|image_prompt|input_images/.test(key)
    ).map(([key, schema]: any) => {
      const maxItems = schema?.maxItems ?? schema?.items?.maxItems ?? null
      const minItems = schema?.minItems ?? schema?.items?.minItems ?? null
      return {
        key,
        type: schema?.type ?? null,
        maxItems,
        minItems,
        schema,
      }
    })

    return NextResponse.json({ model, refs, inputs })
  } catch (error) {
    console.error('[Replicate Schema] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

