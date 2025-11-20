import McpTest from '@/components/McpTest'

export default function Home() {
    return (
        <div className="flex min-h-screen items-center justify-center font-sans bg-black">
            <main className="flex min-h-screen w-full max-w-3xl flex-col items-center justify-between bg-black sm:items-start">
                <McpTest></McpTest>
            </main>
        </div>
    )
}
