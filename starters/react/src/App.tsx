import type { Game } from './background'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'

export function App() {
  const [games, setGames] = useState<Game[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setGames(await sgi.background.call<Game[]>('most-played'))
      setError(null)
    } catch (error) {
      setError(String(error))
    }
  }, [])

  useEffect(() => {
    void load()
    return sgi.on('settings-changed', () => void load())
  }, [load])

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-4 px-8 py-7">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Most played</h1>
        <Button variant="secondary" onClick={load}>
          Refresh
        </Button>
      </div>
      <section className="divide-y rounded-xl bg-card px-5 py-2">
        {error && <p className="py-3 text-destructive">{error}</p>}
        {games?.length === 0 && (
          <p className="py-3 text-muted-foreground">
            Open the Games page in SGI first, then refresh.
          </p>
        )}
        {games?.map(game => (
          <div key={game.appId} className="flex justify-between gap-4 py-3">
            <span>{game.name}</span>
            <span className="text-muted-foreground">
              {Math.round(game.playtimeMinutes / 60)} hours
            </span>
          </div>
        ))}
      </section>
    </main>
  )
}
