'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

interface AppHeaderProps {
  userEmail?: string
}

const tools = [
  { name: 'Image Gen', href: '/generate' },
  { name: 'Video Gen', href: '/video' },
  { name: 'Upscaler', href: '#' },
  { name: 'Library', href: '/library' },
]

export default function AppHeader({ userEmail }: AppHeaderProps) {
  const pathname = usePathname()
  const router = useRouter()

  const handleSignOut = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/')
    router.refresh()
  }

  return (
    <header className="fixed top-0 left-0 right-0 z-[1000] bg-black/80 backdrop-blur-md border-b border-[#333]">
      <div className="flex items-center justify-between px-8 h-16 max-w-[1400px] mx-auto relative">
        {/* Logo */}
        <div className="flex items-center gap-3">
          <Link href="/generate" className="decoration-none">
            <img src="/logo.png" alt="WizardGenie" className="h-6" />
          </Link>
        </div>

        {/* Center navigation - Exactly centered */}
        <nav className="absolute left-1/2 -translate-x-1/2 hidden md:flex items-center gap-8 z-10">
          {tools.map((tool) => (
            <Link
              key={tool.name}
              href={tool.href}
              className={`text-sm font-medium transition-colors decoration-none ${
                pathname === tool.href
                  ? 'text-white'
                  : 'text-[#d4d4d4] hover:text-white'
              }`}
            >
              {tool.name}
            </Link>
          ))}
        </nav>

        {/* Right side */}
        <div className="flex items-center gap-4">
          {/* Credits */}
          <div className="text-sm font-medium text-[#d4d4d4] flex items-center gap-1.5">
            <span>2,450</span>
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polyline>
            </svg>
          </div>

          {/* User Account Button */}
          <div className="relative group">
            <button className="bg-white text-black px-4 py-2 rounded-md text-sm font-medium hover:bg-zinc-200 transition-colors cursor-pointer">
              Account
            </button>
            
            {/* Dropdown */}
            <div className="absolute right-0 top-full mt-2 w-48 bg-[#111] border border-[#333] rounded-lg shadow-2xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-[1001] p-1">
              <div className="p-3 border-b border-[#333]">
                <p className="text-[10px] text-[#d4d4d4] uppercase tracking-widest mb-1">Account</p>
                <p className="text-sm text-white truncate font-medium">{userEmail}</p>
              </div>
              <div className="py-1">
                <button
                  onClick={handleSignOut}
                  className="w-full text-left px-3 py-2 text-sm text-[#d4d4d4] hover:text-white hover:bg-[#333] rounded-md transition-colors cursor-pointer"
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
