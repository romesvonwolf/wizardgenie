import Link from 'next/link'

export default function AuthCodeError() {
  return (
    <div className="min-h-screen bg-black flex items-center justify-center">
      <div className="text-center">
        <h1 className="text-2xl font-semibold text-white mb-4">
          Authentication Error
        </h1>
        <p className="text-gray-400 mb-8">
          There was a problem with your login link. It may have expired or already been used.
        </p>
        <Link
          href="/login"
          className="inline-block bg-white text-black px-6 py-3 rounded-full font-semibold hover:opacity-90 transition-opacity"
        >
          Try Again
        </Link>
      </div>
    </div>
  )
}

