'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'

interface Collection {
  id: string
  name: string
  description: string | null
  created_at: string
  updated_at: string
  collection_items: Array<{
    id: string
    generation_id: string
    generation_type: 'image' | 'video'
    sort_order: number
  }>
}

interface CollectionsManagerProps {
  onAddToCollection: (collectionId: string, generationId: string, type: 'image' | 'video') => Promise<void>
  generationType: 'image' | 'video'
}

export default function CollectionsManager({ onAddToCollection, generationType }: CollectionsManagerProps) {
  const supabase = createClient()
  const [collections, setCollections] = useState<Collection[]>([])
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [newCollectionName, setNewCollectionName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')

  useEffect(() => {
    loadCollections()
  }, [])

  const loadCollections = async () => {
    try {
      const res = await fetch('/api/collections')
      const data = await res.json()
      if (data.collections) {
        setCollections(data.collections)
      }
    } catch (error) {
      console.error('Failed to load collections:', error)
    }
  }

  const createCollection = async () => {
    if (!newCollectionName.trim()) return

    try {
      const res = await fetch('/api/collections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newCollectionName.trim() }),
      })
      const data = await res.json()
      if (data.collection) {
        setCollections([data.collection, ...collections])
        setNewCollectionName('')
        setShowCreateModal(false)
      }
    } catch (error) {
      console.error('Failed to create collection:', error)
    }
  }

  const updateCollection = async (id: string, name: string) => {
    try {
      const res = await fetch(`/api/collections/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      })
      const data = await res.json()
      if (data.collection) {
        setCollections(collections.map(c => c.id === id ? data.collection : c))
        setEditingId(null)
      }
    } catch (error) {
      console.error('Failed to update collection:', error)
    }
  }

  const deleteCollection = async (id: string) => {
    if (!confirm('Delete this collection? Items will not be deleted, only removed from this collection.')) return

    try {
      await fetch(`/api/collections/${id}`, { method: 'DELETE' })
      setCollections(collections.filter(c => c.id !== id))
    } catch (error) {
      console.error('Failed to delete collection:', error)
    }
  }

  return (
    <div className="space-y-4 mt-8 border-t border-[#1a1a1a] pt-6">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-white uppercase tracking-widest">Collections</h3>
        <button
          onClick={() => setShowCreateModal(true)}
          className="px-4 py-1.5 bg-[#8fb4ff]/10 border border-[#8fb4ff]/30 text-[#8fb4ff] rounded-full text-[10px] font-bold uppercase tracking-widest hover:bg-[#8fb4ff]/20 transition-all cursor-pointer"
        >
          + New Folder
        </button>
      </div>

      {collections.length === 0 && (
        <p className="text-[11px] text-[#555] text-center py-8">
          Create folders to organize your favorites
        </p>
      )}

      <div className="space-y-2">
        {collections.map((collection) => (
          <div
            key={collection.id}
            className="bg-[#0a0a0a] border border-[#1a1a1a] rounded-lg p-4 hover:border-[#2a2a2a] transition-colors group"
          >
            <div className="flex items-center justify-between">
              {editingId === collection.id ? (
                <input
                  type="text"
                  value={editingName}
                  onChange={(e) => setEditingName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') updateCollection(collection.id, editingName)
                    if (e.key === 'Escape') setEditingId(null)
                  }}
                  onBlur={() => {
                    if (editingName.trim()) updateCollection(collection.id, editingName)
                    else setEditingId(null)
                  }}
                  autoFocus
                  className="flex-1 bg-black border border-[#8fb4ff] rounded px-2 py-1 text-sm text-white outline-none"
                />
              ) : (
                <div className="flex items-center gap-3 flex-1">
                  <svg className="w-4 h-4 text-[#8fb4ff]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
                  </svg>
                  <span className="text-sm font-medium text-white">{collection.name}</span>
                  <span className="text-[10px] text-[#555]">
                    {collection.collection_items?.length || 0} items
                  </span>
                </div>
              )}
              <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                <button
                  onClick={() => {
                    setEditingId(collection.id)
                    setEditingName(collection.name)
                  }}
                  className="p-1.5 hover:bg-white/5 rounded cursor-pointer"
                  title="Rename"
                >
                  <svg className="w-3.5 h-3.5 text-[#666]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                  </svg>
                </button>
                <button
                  onClick={() => deleteCollection(collection.id)}
                  className="p-1.5 hover:bg-red-500/10 rounded cursor-pointer"
                  title="Delete"
                >
                  <svg className="w-3.5 h-3.5 text-red-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                  </svg>
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Create Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[3000] flex items-center justify-center p-6 bg-black/80" onClick={() => setShowCreateModal(false)}>
          <div
            className="w-full max-w-md bg-[#0b0f1a] border border-[#2a3350] rounded-xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-white">New Collection</h3>
            <input
              type="text"
              value={newCollectionName}
              onChange={(e) => setNewCollectionName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') createCollection()
                if (e.key === 'Escape') setShowCreateModal(false)
              }}
              placeholder="Collection name..."
              autoFocus
              className="w-full bg-black border border-[#222] text-white rounded-lg px-4 py-2.5 text-sm outline-none focus:border-[#8fb4ff]"
            />
            <div className="flex gap-3">
              <button
                onClick={() => setShowCreateModal(false)}
                className="flex-1 px-4 py-2 bg-transparent border border-[#222] text-white rounded-lg text-sm font-medium hover:bg-white/5 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={createCollection}
                disabled={!newCollectionName.trim()}
                className="flex-1 px-4 py-2 bg-[#8fb4ff] text-black rounded-lg text-sm font-bold hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

