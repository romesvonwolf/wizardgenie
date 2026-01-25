import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'

export default async function Home() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (user) {
    redirect('/generate')
  }

  return (
    <div className="min-h-screen bg-black flex flex-col">
      {/* Subtle glow effect */}
      <div className="fixed top-0 right-0 w-[600px] h-[600px] bg-[radial-gradient(circle,rgba(255,171,0,0.05)_0%,transparent_70%)] pointer-events-none" />
      
      {/* Header */}
      <header className="flex items-center justify-between p-6 md:px-10">
        <span className="text-2xl font-bold text-white tracking-tight">WizardGenie</span>
        <Link
          href="/login"
          className="bg-transparent border border-gray-800 text-white px-5 py-2 rounded-full text-sm font-medium hover:border-white hover:bg-white/5 transition-all"
        >
          Sign In
        </Link>
      </header>

      {/* Main content */}
      <main className="flex-1 flex items-center justify-center px-6">
        <div className="text-center max-w-3xl">
          <h1 className="text-5xl md:text-7xl font-semibold text-white tracking-tight mb-6 leading-tight">
            Create the universe.
          </h1>
          <p className="text-gray-500 text-lg md:text-xl mb-12 max-w-xl mx-auto">
            High-fidelity generative tools for the next frontier of human creativity.
          </p>
          <Link
            href="/login"
            className="inline-block bg-white text-black px-8 py-4 rounded-full text-base font-semibold hover:opacity-90 transition-opacity"
          >
            Get Started
          </Link>
        </div>
      </main>

      {/* Footer */}
      <footer className="py-8 border-t border-gray-900">
        <div className="flex justify-center gap-8 mb-6">
          <a href="#" className="text-gray-600 hover:text-white text-sm transition-colors">About</a>
          <a href="#" className="text-gray-600 hover:text-white text-sm transition-colors">Pricing</a>
          <a href="#" className="text-gray-600 hover:text-white text-sm transition-colors">Privacy</a>
          <a href="#" className="text-gray-600 hover:text-white text-sm transition-colors">Terms</a>
        </div>
        <p className="text-center text-gray-700 text-sm">© 2026 WizardGenie. All rights reserved.</p>
      </footer>
    </div>
  )
}
