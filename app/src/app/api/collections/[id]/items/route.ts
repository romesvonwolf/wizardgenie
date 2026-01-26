import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

// POST - Add an item to a collection
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { generation_id, generation_type } = body

    if (!generation_id || !generation_type) {
      return NextResponse.json({ error: 'generation_id and generation_type are required' }, { status: 400 })
    }

    if (!['image', 'video'].includes(generation_type)) {
      return NextResponse.json({ error: 'generation_type must be "image" or "video"' }, { status: 400 })
    }

    // Verify collection belongs to user
    const { data: collection, error: collError } = await supabase
      .from('collections')
      .select('id')
      .eq('id', id)
      .eq('user_id', user.id)
      .single()

    if (collError || !collection) {
      return NextResponse.json({ error: 'Collection not found' }, { status: 404 })
    }

    // Get next sort order
    const { count } = await supabase
      .from('collection_items')
      .select('*', { count: 'exact', head: true })
      .eq('collection_id', id)

    const { data, error } = await supabase
      .from('collection_items')
      .insert({
        collection_id: id,
        generation_id,
        generation_type,
        sort_order: (count || 0) + 1,
      })
      .select()
      .single()

    if (error) {
      // Handle duplicate
      if (error.code === '23505') {
        return NextResponse.json({ error: 'Item already in collection' }, { status: 409 })
      }
      throw error
    }

    return NextResponse.json({ item: data })
  } catch (error) {
    console.error('[Collection Items POST] Error:', error)
    return NextResponse.json({ error: 'Failed to add item to collection' }, { status: 500 })
  }
}

// DELETE - Remove an item from a collection
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const itemId = searchParams.get('itemId')

    if (!itemId) {
      return NextResponse.json({ error: 'itemId query parameter required' }, { status: 400 })
    }

    // Verify collection belongs to user
    const { data: collection, error: collError } = await supabase
      .from('collections')
      .select('id')
      .eq('id', id)
      .eq('user_id', user.id)
      .single()

    if (collError || !collection) {
      return NextResponse.json({ error: 'Collection not found' }, { status: 404 })
    }

    const { error } = await supabase
      .from('collection_items')
      .delete()
      .eq('id', itemId)
      .eq('collection_id', id)

    if (error) throw error

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[Collection Items DELETE] Error:', error)
    return NextResponse.json({ error: 'Failed to remove item from collection' }, { status: 500 })
  }
}

// PATCH - Update item sort order
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { items } = body // Array of { id, sort_order }

    if (!Array.isArray(items)) {
      return NextResponse.json({ error: 'items array required' }, { status: 400 })
    }

    // Verify collection belongs to user
    const { data: collection, error: collError } = await supabase
      .from('collections')
      .select('id')
      .eq('id', id)
      .eq('user_id', user.id)
      .single()

    if (collError || !collection) {
      return NextResponse.json({ error: 'Collection not found' }, { status: 404 })
    }

    // Update sort orders
    const updates = items.map((item) =>
      supabase
        .from('collection_items')
        .update({ sort_order: item.sort_order })
        .eq('id', item.id)
        .eq('collection_id', id)
    )

    await Promise.all(updates)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[Collection Items PATCH] Error:', error)
    return NextResponse.json({ error: 'Failed to update item order' }, { status: 500 })
  }
}

