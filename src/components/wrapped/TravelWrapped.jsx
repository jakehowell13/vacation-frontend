import { useEffect, useRef, useState } from "react"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/providers/AuthProvider"
import { Postcard } from "@/components/trips/Postcard"
import { ArrowLeft, ArrowRight, Sparkles, X } from "lucide-react"
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet"
import "leaflet/dist/leaflet.css"
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { recapStats } from "./recap"

const dateFormat = new Intl.DateTimeFormat(undefined, {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
})
const navStyle = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-background px-4 font-bold text-foreground hover:bg-accent disabled:opacity-40"

function FitMap({ positions }) {
  const map = useMap()
  useEffect(() => {
    map.invalidateSize()
    map.fitBounds(positions, { padding: [28, 28], maxZoom: 8, animate: false })
  }, [map, positions])
  return null
}

function RecapMap({ pins, route = false }) {
  if (!pins.length) return null
  const positions = pins.map((pin) => pin.position)
  return (
    <div className="isolate mt-5 overflow-hidden rounded-2xl border border-border">
      <MapContainer center={positions[0]} zoom={4} scrollWheelZoom={false} className="h-[clamp(11rem,32dvh,19rem)] w-full sm:h-56">
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <FitMap positions={positions} />
        {route && <Polyline positions={positions} pathOptions={{ color: "var(--primary)", dashArray: "5 7" }} />}
        {pins.map(({ position, label }, index) => (
          <CircleMarker key={index} center={position} radius={7} pathOptions={{ color: "var(--primary)", fillColor: "var(--primary)", fillOpacity: 1 }}><Tooltip>{label}</Tooltip></CircleMarker>
        ))}
      </MapContainer>
    </div>
  )
}

function TripPostcards({ trips, title }) {
  return (
    <section className="mt-7">
      <h3 className="mb-3 text-lg font-black tracking-tight">{title}</h3>
      <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2">
        {trips.map(({ trip, start, end }) => (
          <li key={trip.tripID ?? JSON.stringify([trip.name, trip.location, start, end])} className="min-w-0">
            <Postcard trip={trip} dateLabel={dateFormat.formatRange(start, end)} smallText />
          </li>
        ))}
      </ul>
    </section>
  )
}

const postcardColumns = 4
const postcardRows = 7
const postcardTilts = [-23, 12, -7, 19, -15, 8, 25, -11, 16]
const postcardScatter = Array.from({ length: postcardColumns * postcardRows }, (_, index) => {
  const column = index % postcardColumns
  const row = Math.floor(index / postcardColumns)
  return {
    left: `${(column + 0.5) * 100 / postcardColumns + (row % 2 ? 3 : -3)}%`,
    top: `${(row + 0.5) * 100 / postcardRows + (column % 2 ? 2 : -2)}%`,
    width: `max(${(1.72 + (index % 4) * 0.09) * 100 / postcardColumns}%, ${(1.72 + ((index + 2) % 4) * 0.09) * 100 / postcardRows * 4 / 3}cqh)`,
    rotate: `${postcardTilts[index % postcardTilts.length]}deg`,
  }
})

const featuredPostcards = [
  { left: "14%", top: "20%", width: "37%", rotate: "-14deg" },
  { left: "22%", top: "76%", width: "38%", rotate: "12deg" },
  { left: "80%", top: "85%", width: "35%", rotate: "-9deg" },
]

function PostcardBackdrop({ trips }) {
  const covers = trips.map(({ trip }) => trip.coverPhotoSasUrl).filter(Boolean)
  const palettes = [
    "from-violet-950 via-fuchsia-800 to-pink-400",
    "from-slate-900 via-teal-800 to-sky-400",
    "from-rose-950 via-amber-700 to-amber-300",
  ]

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[#35263f] [container-type:size]">
      {[...postcardScatter, ...featuredPostcards].map((position, index) => {
        const isFeatured = index >= postcardScatter.length
        const cover = covers.length ? covers[index % covers.length] : null
        return (
          <div
            key={index}
            className={`absolute aspect-[4/3] -translate-1/2 overflow-hidden rounded-sm border-4 border-stone-100 bg-linear-to-br shadow-lg shadow-black/40 sm:border-[6px] ${palettes[index % palettes.length]} ${isFeatured ? "z-10 shadow-xl shadow-black/50" : ""}`}
            style={position}
          >
            {cover && <img src={cover} alt="" decoding="async" className="size-full object-cover" />}
          </div>
        )
      })}
      <div className="absolute inset-0 z-20 bg-black/55" />
    </div>
  )
}

function YearAtAGlance({ year, recap }) {
  const { user } = useAuth()
  const userId = user?.id
  const [profilePhoto, setProfilePhoto] = useState(null)
  const avatarUrl = profilePhoto?.userId === userId ? profilePhoto?.url : null

  useEffect(() => {
    if (!userId) return
    let active = true
    async function loadProfilePhoto() {
      const { data } = await supabase.from("profiles").select("avatar_path").eq("id", userId).maybeSingle()
      if (!active || !data?.avatar_path) return
      const { data: { publicUrl } } = supabase.storage.from("profile-avatars").getPublicUrl(data.avatar_path)
      setProfilePhoto({ userId, url: publicUrl })
    }
    void loadProfilePhoto()
    return () => { active = false }
  }, [userId])

  const { longest } = recap
  const longestName = longest.trip.name || longest.trip.location
  const nights = `${longest.nights} ${longest.nights === 1 ? "night" : "nights"}`
  const highlights = [
    ["Busiest month", recap.busiestMonth ?? "Tie"],
    ["Longest trip", longestName ? `${longestName} · ${nights}` : nights],
  ]

  return (
    <div className="mx-auto mt-5 w-full max-w-lg text-center text-white drop-shadow-[0_2px_5px_rgba(0,0,0,.85)]">
      {avatarUrl && <img src={avatarUrl} alt="Your profile photo" className="mx-auto size-[clamp(6.5rem,27vw,10rem)] rounded-full border-2 border-white/90 object-cover" />}
      <p className="mt-2 text-[clamp(3.75rem,14vw,5.5rem)] leading-none font-black tracking-tight">{year}</p>
      <dl className="mt-3 grid gap-1 text-sm sm:text-base">
        {highlights.map(([label, value]) => (
          <div key={label} className="flex flex-wrap justify-center gap-x-2">
            <dt className="font-bold">{label}</dt>
            <dd className="max-w-full wrap-break-word">{value}</dd>
          </div>
        ))}
      </dl>
      <dl className="mt-5 grid grid-cols-3 gap-1 border-t border-white/40 pt-3">
        {recapStats(recap).map(([value, label]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-xs sm:text-sm">{label}</dt>
            <dd className="text-2xl font-black sm:text-3xl">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function TravelWrapped({ year, recap, featured = false }) {
  const [step, setStep] = useState(0)
  const swipe = useRef(null)
  if (!recap.count) return null

  const { longest, repeat, busiestMonth, busiestMonthIndex, trips } = recap
  const mostlyShort = recap.shortTrips > recap.count / 2
  const slides = [
    {
      title: "Your year on the map",
      body: <>
        <dl className="mt-4 grid grid-cols-3 gap-2">
          {recapStats(recap).map(([value, label]) => (
            <div key={label} className="rounded-2xl border border-primary/15 bg-card px-3 py-4 text-card-foreground shadow-sm sm:px-4">
              <dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-3xl font-black text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
        <RecapMap pins={recap.pins} />
        {recap.destinations.length > 0 && <p className="mt-4 text-sm text-muted-foreground">{recap.destinations.map(({ location }) => location).join(" · ")}</p>}
        {!recap.pins.length && <p className="mt-3 text-sm text-muted-foreground">Add coordinates to your trips to see them on the map.</p>}
        <TripPostcards trips={trips} title="Postcards from your year" />
      </>,
    },
    ...(recap.count > 1 ? [{
      title: mostlyShort ? "You made the most of a few days" : "You made time to get away",
      body: <>
        <p className="mt-5 text-xl text-muted-foreground">{mostlyShort
          ? `${recap.shortTrips} of your ${recap.count} trips lasted three nights or less.`
          : `You spent ${recap.nights} nights away across ${recap.count} trips.`}</p>
        <TripPostcards
          trips={mostlyShort ? trips.filter(({ nights }) => nights <= 3) : trips}
          title={mostlyShort ? "Your quick getaways" : "Your trips"}
        />
      </>,
    }] : []),
    {
      title: recap.count === 1 ? "The trip you took" : "Your longest getaway",
      body: <>
        <div className="mt-5">
          <Postcard trip={longest.trip} dateLabel={dateFormat.formatRange(longest.start, longest.end)} />
        </div>
        <p className="mt-3 text-sm font-semibold text-muted-foreground">{longest.nights} {longest.nights === 1 ? "night away" : "nights away"}</p>
        {longest.pins.length > 1 && <RecapMap pins={longest.pins} route />}
      </>,
    },
    ...(repeat || (recap.count > 1 && busiestMonth) ? [{
      title: repeat ? "Back for more" : "Your busiest travel month",
      body: <>
        <p className="mt-5 text-xl text-muted-foreground">{repeat
          ? `You went to ${repeat.location} on ${repeat.visits} different trips.`
          : `You wrapped up ${recap.busiest} trips in ${busiestMonth}.`}</p>
        <TripPostcards
          trips={repeat
            ? trips.filter(({ destinationKeys }) => destinationKeys.has(repeat.key))
            : trips.filter(({ end }) => new Date(end).getUTCMonth() === busiestMonthIndex)}
          title={repeat ? `Postcards from ${repeat.location}` : `Postcards from ${busiestMonth}`}
        />
      </>,
    }] : []),
    { title: "Your year at a glance", body: <YearAtAGlance year={year} recap={recap} /> },
  ]
  const activeStep = Math.min(step, slides.length - 1)
  const isShareSlide = activeStep === slides.length - 1
  const move = (direction) => setStep(Math.max(0, Math.min(slides.length - 1, activeStep + direction)))

  return (
    <Dialog onOpenChange={(open) => { if (open) setStep(0) }}>
      <DialogTrigger className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold transition ${featured ? "bg-primary text-primary-foreground shadow-md shadow-primary/20 hover:bg-primary/90" : "border border-primary/25 bg-background text-foreground hover:bg-primary/10"}`}>
        <Sparkles size={16} /> {year} Travel Wrapped
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        showCloseButton={false}
        className="z-[1100] flex max-h-[92svh] flex-col gap-0 overflow-hidden border border-primary/15 bg-background p-0 text-foreground shadow-2xl sm:max-w-xl max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0 max-sm:ring-0 motion-reduce:animate-none!"
      >
        {isShareSlide && <PostcardBackdrop trips={trips} />}
        <header className={`relative shrink-0 border-b border-primary/10 px-5 pb-4 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6 ${isShareSlide ? "bg-background/90 backdrop-blur-sm" : "bg-background"}`}>
          <div className="mb-2 flex items-center justify-between gap-4">
            <DialogTitle className="flex items-center gap-2 text-sm font-bold">
              <Sparkles size={17} className="text-primary" aria-hidden="true" />
              {year} Travel Wrapped
            </DialogTitle>
            <DialogClose className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Close Travel Wrapped">
              <X size={20} />
            </DialogClose>
          </div>
          <div aria-hidden="true" className="flex gap-1.5">
            {slides.map(({ title }, index) => <span key={title} className={`h-1 flex-1 rounded-full ${index <= activeStep ? "bg-primary" : "bg-primary/15"}`} />)}
          </div>
        </header>
        <section key={activeStep} className={`relative isolate min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-8 sm:px-6 sm:py-7 ${isShareSlide ? "" : "bg-linear-to-br from-primary/15 via-background to-background"}`}
          onTouchStart={(event) => {
            swipe.current = event.target.closest(".leaflet-container") ? null : event.touches[0]
          }}
          onTouchEnd={(event) => {
            const start = swipe.current
            swipe.current = null
            if (!start) return
            const { clientX, clientY } = event.changedTouches[0]
            const x = clientX - start.clientX
            if (Math.abs(x) > 55 && Math.abs(x) > Math.abs(clientY - start.clientY)) move(x > 0 ? -1 : 1)
          }}>
          <div className="relative">
            <h2 className={`text-balance text-[clamp(2rem,8vw,3.5rem)] leading-[0.98] font-black tracking-tight sm:text-4xl ${isShareSlide ? "mx-auto w-fit text-center text-white drop-shadow-md" : "max-w-[17ch]"}`}>{slides[activeStep].title}</h2>
            {slides[activeStep].body}
          </div>
        </section>
        <footer className={`relative flex shrink-0 items-center justify-between gap-2 border-t border-border px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 ${isShareSlide ? "bg-background/90 backdrop-blur-sm" : "bg-background"}`}>
          <button type="button" className={navStyle} disabled={activeStep === 0} onClick={() => move(-1)}><ArrowLeft size={16} /> Back</button>
          <span className="text-xs font-semibold text-muted-foreground" aria-live="polite">{activeStep + 1} of {slides.length}<span className="sr-only">, {slides[activeStep].title}</span></span>
          {isShareSlide
            ? <DialogClose className={navStyle}>Done</DialogClose>
            : <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 font-bold text-primary-foreground hover:bg-primary/90" onClick={() => move(1)}>Next <ArrowRight size={16} /></button>}
        </footer>
      </DialogContent>
    </Dialog>
  )
}
