'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

interface AppHeaderProps {
  userEmail?: string
}

const tools = [
  { name: 'Image Gen', href: '/generate', active: true },
  { name: 'Video Gen', href: '#', soon: true },
  { name: 'Upscaler', href: '#', soon: true },
  { name: 'Library', href: '/library', soon: false },
]

export default function AppHeader({ userEmail }: AppHeaderProps) {
  const pathname = usePathname()
  const router = useRouter()
  const supabase = createClient()

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    router.push('/')
    router.refresh()
  }

  const getInitials = (email?: string) => {
    if (!email) return 'U'
    return email.charAt(0).toUpperCase()
  }

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-black/80 backdrop-blur-md border-b border-gray-900">
      <div className="flex items-center justify-between px-6 py-4">
        {/* Logo */}
        <Link href="/generate" className="text-xl font-bold text-white tracking-tight">
          WizardGenie
        </Link>

        {/* Center navigation */}
        <nav className="hidden md:flex items-center gap-1">
          {tools.map((tool) => (
            <Link
              key={tool.name}
              href={tool.soon ? '#' : tool.href}
              className={`relative px-4 py-2 rounded-full text-sm font-medium transition-all ${
                pathname === tool.href
                  ? 'text-white bg-white/10'
                  : 'text-gray-500 hover:text-white'
              } ${tool.soon ? 'cursor-not-allowed' : ''}`}
            >
              {tool.name}
              {tool.soon && (
                <span className="ml-2 text-[10px] bg-[#ffab00] text-black px-1.5 py-0.5 rounded font-semibold">
                  Soon
                </span>
              )}
            </Link>
          ))}
        </nav>

        {/* Right side */}
        <div className="flex items-center gap-4">
          {/* Credits */}
          <div className="hidden sm:flex items-center gap-2 text-sm">
            <span className="text-[#ffab00] font-semibold">2,450</span>
            <span className="text-[#ffab00]">⚡</span>
          </div>

          {/* User menu */}
          <div className="relative group">
            <button className="w-9 h-9 rounded-full bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center text-white text-sm font-semibold">
              {getInitials(userEmail)}
            </button>
            
            {/* Dropdown */}
            <div className="absolute right-0 top-full mt-2 w-48 bg-[#111] border border-gray-800 rounded-lg shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all">
              <div className="p-3 border-b border-gray-800">
                <p className="text-xs text-gray-500">Signed in as</p>
                <p className="text-sm text-white truncate">{userEmail}</p>
              </div>
              <div className="p-1">
                <button
                  onClick={handleSignOut}
                  className="w-full text-left px-3 py-2 text-sm text-gray-400 hover:text-white hover:bg-white/5 rounded transition-colors"
                >
                  Sign out
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  )
}

