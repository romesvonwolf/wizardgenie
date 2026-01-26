import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

// GET - List all collections for the user
export async function GET() {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data, error } = await supabase
      .from('collections')
      .select(`
        *,
        collection_items (
          id,
          generation_id,
          generation_type,
          sort_order
        )
      `)
      .order('created_at', { ascending: false })

    if (error) throw error

    return NextResponse.json({ collections: data })
  } catch (error) {
    console.error('[Collections GET] Error:', error)
    return NextResponse.json({ error: 'Failed to fetch collections' }, { status: 500 })
  }
}

// POST - Create a new collection
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { name, description } = body

    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Collection name is required' }, { status: 400 })
    }

    const { data, error } = await supabase
      .from('collections')
      .insert({
        user_id: user.id,
        name: name.trim(),
        description: description?.trim() || null,
      })
      .select()
      .single()

    if (error) throw error

    return NextResponse.json({ collection: data })
  } catch (error) {
    console.error('[Collections POST] Error:', error)
    return NextResponse.json({ error: 'Failed to create collection' }, { status: 500 })
  }
}

