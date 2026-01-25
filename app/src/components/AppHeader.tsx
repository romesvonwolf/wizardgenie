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
  { name: 'Video Gen', href: '#' },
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
    <header className="fixed top-0 left-0 right-0 z-[1000] bg-black/80 backdrop-blur-[10px] border-b border-[#222]">
      <div className="flex items-center justify-between px-10 py-6 max-w-[1400px] mx-auto relative">
        {/* Logo */}
        <div className="flex items-center gap-3">
          <Link href="/generate" className="text-2xl font-bold text-white tracking-tighter decoration-none">
            WizardGenie
          </Link>
        </div>

        {/* Center navigation - Exactly centered */}
        <nav className="absolute left-1/2 -translate-x-1/2 hidden md:flex items-center gap-8">
          {tools.map((tool) => (
            <Link
              key={tool.name}
              href={tool.href}
              className={`text-sm font-medium transition-colors decoration-none ${
                pathname === tool.href
                  ? 'text-white'
                  : 'text-[#888] hover:text-white'
              }`}
            >
              {tool.name}
            </Link>
          ))}
        </nav>

        {/* Right side */}
        <div className="flex items-center gap-5">
          {/* Credits */}
          <div className="text-sm font-semibold text-[#ffab00] flex items-center gap-1">
            <span>2,450</span>
            <span>⚡</span>
          </div>

          {/* User Account Button - Styled like mockup */}
          <div className="relative group">
            <button className="bg-transparent border border-[#222] text-white px-5 py-2 rounded-full text-[13px] font-semibold hover:border-white hover:bg-white/5 transition-all cursor-pointer">
              Account
            </button>
            
            {/* Dropdown */}
            <div className="absolute right-0 top-full mt-2 w-48 bg-[#0a0a0a] border border-[#222] rounded-xl shadow-2xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-[1001] p-1">
              <div className="p-3 border-b border-[#1a1a1a]">
                <p className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Account</p>
                <p className="text-sm text-white truncate font-medium">{userEmail}</p>
              </div>
              <div className="py-1">
                <button
                  onClick={handleSignOut}
                  className="w-full text-left px-3 py-2 text-[13px] text-gray-400 hover:text-white hover:bg-white/5 rounded-lg transition-colors cursor-pointer"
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
