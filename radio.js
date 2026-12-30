// Local radio. Keep metadata and audio in separate stores so loading the
// browser library never reads the full collection into the tab.
const accepts = /\.(mp3|mp2|m4a|mp4|wav|flac|opus|ogg|oga|aac|webm)$/i
const clock = (seconds) =>
  Number.isFinite(seconds)
    ? Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
    : '–:––'
const utf8 = new TextDecoder()
const latin = new TextDecoder('windows-1252')
const clean = (s) =>
  s
    .replace(/[\x00-\x1f]/g, ' ')
    .trim()
    .slice(0, 180)

async function inspect(file, artOnly = false) {
  // Only read leading tags, with an optional small trailer for ID3v1 or
  // end-indexed MP4. Skip exceptionally large art without blocking playback.
  const result = {}
  let data = new Uint8Array(await file.slice(0, 65536).arrayBuffer())
  const max = 3 * 1024 * 1024
  const str = (p, n) => latin.decode(data.subarray(p, p + n))
  const u32 = (p, le = false) => new DataView(data.buffer).getUint32(p, le)
  const sync = (p) => data[p] * 2097152 + data[p + 1] * 16384 + data[p + 2] * 128 + data[p + 3]
  const cover = (p, end) => {
    if (!artOnly || p < 0 || p >= end || end > data.length) return
    const mime =
      data[p] === 255 ? 'image/jpeg' : data[p] === 137 ? 'image/png' : str(p, 4) === 'RIFF' ? 'image/webp' : null
    if (mime) result.art = new Blob([data.subarray(p, end)], { type: mime })
  }
  const comment = (p, end) => {
    p += 4 + u32(p, true)
    let n = Math.min(512, u32(p, true))
    p += 4
    while (n-- && p + 4 < end) {
      const len = u32(p, true)
      p += 4
      if (p + len > end) break
      const field = utf8.decode(data.subarray(p, p + Math.min(512, len)))
      if (/^title=/i.test(field)) result.title = clean(field.slice(6))
      if (/^artist=/i.test(field)) result.artist = clean(field.slice(7))
      p += len
    }
  }
  try {
    if (str(0, 3) === 'ID3') {
      const v = data[3],
        end = Math.min(10 + sync(6), max)
      if (end > data.length) data = new Uint8Array(await file.slice(0, end).arrayBuffer())
      let p = 10
      if (data[5] & 64) p += v === 4 ? sync(10) : u32(10) + 4
      while (p + 10 <= end) {
        const name = str(p, v === 2 ? 3 : 4)
        const len = v === 4 ? sync(p + 4) : v === 2 ? u32(p + 2) & 0xffffff : u32(p + 4)
        p += v === 2 ? 6 : 10
        if (!len || p + len > end) break
        const code = data[p]
        if (['TIT2', 'TT2', 'TPE1', 'TP1'].includes(name)) {
          const dec = [latin, new TextDecoder('utf-16'), new TextDecoder('utf-16be'), utf8][code] || utf8
          result[name.startsWith('TP') ? 'artist' : 'title'] = clean(
            dec.decode(data.subarray(p + 1, p + Math.min(len, 1025))),
          )
        } else if (name === 'APIC' || name === 'PIC') {
          const mimeEnd = name === 'PIC' ? p + 3 : data.indexOf(0, p + 1)
          const step = code === 1 || code === 2 ? 2 : 1
          let start = mimeEnd + 2
          while (start < p + len && (data[start] || (step === 2 && data[start + 1]))) start += step
          cover(start + step, p + len)
        }
        p += len
      }
    } else if (str(0, 4) === 'fLaC') {
      let p = 4
      for (let k = 0; k < 96 && p + 4 < data.length; k++) {
        const kind = data[p] & 127,
          last = data[p] & 128
        const end = p + 4 + (u32(p) & 0xffffff)
        p += 4
        if (end > max) break
        if (end > data.length) data = new Uint8Array(await file.slice(0, end + 65536).arrayBuffer())
        if (kind === 4) comment(p, end)
        if (kind === 6 && artOnly) {
          p += 8 + u32(p + 4)
          p += 4 + u32(p)
          cover(p + 20, end)
        }
        if (last) break
        p = end
      }
    } else if (str(0, 4) === 'OggS') {
      const marker = /OpusTags|\x03vorbis/.exec(latin.decode(data))
      if (marker) comment(marker.index + marker[0].length, data.length)
    } else if (str(0, 4) === 'RIFF') {
      const tags = latin.decode(data)
      for (const [field, key] of [
        ['INAM', 'title'],
        ['IART', 'artist'],
      ]) {
        const n = tags.indexOf(field)
        if (n > 0) result[key] = clean(str(n + 8, Math.min(200, u32(n + 4, true))))
      }
    } else if (str(4, 4) === 'ftyp') {
      if (!latin.decode(data).includes('moov'))
        data = new Uint8Array(await file.slice(-Math.min(max, file.size)).arrayBuffer())
      else if (artOnly) data = new Uint8Array(await file.slice(0, max).arrayBuffer())
      const tagText = latin.decode(data)
      for (const [field, key] of [
        ['©nam', 'title'],
        ['©ART', 'artist'],
        ['aART', 'artist'],
        ['covr', 'art'],
      ]) {
        const n = tagText.indexOf(field)
        if (n < 4 || str(n + 8, 4) !== 'data' || result[key]) continue
        const end = n - 4 + u32(n - 4)
        if (key === 'art') cover(n + 20, end)
        else result[key] = clean(utf8.decode(data.subarray(n + 20, Math.min(end, n + 512))))
      }
    }
    if (!artOnly && !result.title && /\.mp3$/i.test(file.name)) {
      data = new Uint8Array(await file.slice(-128).arrayBuffer())
      if (str(0, 3) === 'TAG') {
        result.title = clean(str(3, 30))
        result.artist = clean(str(33, 30))
      }
    }
  } catch {
    /* malformed metadata should never prevent listening */
  }
  return result
}

function openLibrary() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('route-radio-v1', 1)
    request.onupgradeneeded = () => {
      for (const key of ['tracks', 'audio', 'settings']) request.result.createObjectStore(key)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = request.onblocked = reject
  })
}
function read(db, store, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store),
      os = tx.objectStore(store)
    const req = key === undefined ? os.getAll() : os.get(key)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
function write(db, items) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      items.map((x) => x[0]),
      'readwrite',
    )
    for (const [store, key, item] of items) {
      const os = tx.objectStore(store)
      if (item === undefined) os.delete(key)
      else os.put(item, key)
    }
    tx.oncomplete = resolve
    tx.onabort = () => reject(tx.error)
  })
}
async function dropFiles(entries) {
  const files = []
  async function walk(e) {
    if (e.isFile) {
      files.push(await new Promise((r, j) => e.file(r, j)))
      return
    }
    if (!e.isDirectory) return
    const reader = e.createReader()
    while (true) {
      const batch = await new Promise((r, j) => reader.readEntries(r, j))
      if (!batch.length) return
      for (const v of batch) await walk(v)
    }
  }
  for (const entry of entries) await walk(entry)
  return files
}

const panel = `
<style>
.rteFm{--fg:#f6f3ea;--dim:#a5adb8;--gold:#ffbc48;--wire:#ffffff20;color:var(--fg);font:14px DM,'DM Sans',sans-serif;line-height:1.35}
.rteFm *{box-sizing:border-box}
.rteFm [hidden]{display:none!important}
.rteFm .bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.rteFm .main{flex:1;min-width:0}
.rteFm button,.rteFm select,.rteFm input:not([type=range],[type=checkbox]){margin:0;cursor:pointer;color:inherit;border:1px solid var(--wire);background:#262b30;border-radius:7px;padding:8px 11px;min-height:35px;letter-spacing:0;font:600 13px DM,'DM Sans',sans-serif;white-space:nowrap;text-transform:none;box-shadow:none}
.rteFm input[type=search],.rteFm input[type=text]{cursor:text!important}
.rteFm button:hover,.rteFm button[aria-pressed=true]{border-color:var(--gold);color:var(--gold)}
.rteFm button:disabled{opacity:.45;cursor:default}
.rteFm button[data-id=play]{background:var(--gold);color:#121518;min-width:78px}
.rteFm button[data-id=play] svg{height:16px;vertical-align:middle}
.rteFm input{accent-color:var(--gold)}
.rteFm input[type=range]{height:26px;max-width:100%;min-width:0;margin:0}
.rteFm .hero{display:flex;align-items:center;gap:16px;padding:15px;background:#181d21;border:1px solid var(--wire);border-radius:11px}
.rteFm .cover{width:112px;height:112px;flex-shrink:0;border-radius:8px;overflow:hidden;background:radial-gradient(circle,#292727 4%,#ffbc48 5% 17%,#111 18% 20%,transparent 21%),repeating-radial-gradient(circle,#1f2021 0 3px,#2b2f34 3px 4px);box-shadow:inset 0 0 0 1px #ffffff11}
.rteFm .cover img{width:100%;height:100%;object-fit:cover}
.rteFm .cap{font:bold 12px Tall,'Barlow Condensed',sans-serif;letter-spacing:2px;text-transform:uppercase;color:var(--gold)}
.rteFm .clip{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rteFm .song{font:700 27px Tall,'Barlow Condensed',sans-serif;line-height:1.25}
.rteFm small,.rteFm .note{font:500 12px DM,'DM Sans',sans-serif;color:var(--dim)}
.rteFm .section{margin:12px 0}
.rteFm .list{max-height:min(240px,31vh);overflow:auto;border-top:1px solid var(--wire);margin:8px 0}
.rteFm .row{padding:4px 0;border-bottom:1px solid var(--wire);display:flex;gap:6px;align-items:center}
.rteFm .row button{background:none;border:0;min-height:25px;padding:5px 7px}
.rteFm .row .track{display:block;text-align:left}
.rteFm .track span,.rteFm .track small{display:block}
.rteFm .row.selected .track span{color:var(--gold)}
.rteFm .drop{padding:14px 12px;border:1px dashed #ffffff3a;border-radius:9px;justify-content:center}
.rteFm.drag .drop{border-color:var(--gold)}
.rteFm .empty{padding:12px 0;text-align:center;color:var(--dim)}
.rteFm .times{font:500 11px monospace;color:#ced3d7;margin:4px 0 6px}
.rteFm label{font-size:12px;display:flex;gap:6px;align-items:center}
.rteFm .mini{width:74px;max-width:85px}
.rteFm .red{color:#ffaaa0}
@media (max-width:580px){.rteFm .cover{display:none}.rteFm .hero{padding:10px}.rteFm button{padding:8px}.rteFm .bar{gap:6px}.rteFm .main[data-id=search]{min-width:100px}}
</style>
<div class="hero">
  <div class="cover"><img data-id="art" alt="" hidden></div>
  <div class="main">
    <div class="cap clip" data-id="badge">Personal radio</div>
    <div class="song clip" data-id="now">Choose your music</div>
    <div class="note clip" data-id="artist">Play local audio while you drive.</div>
    <div class="bar times"><span data-id="elapsed">0:00</span><input class="main" data-id="seek" type="range" aria-label="Playback position" min="0" max="1000" value="0"><span data-id="duration">–:––</span></div>
    <div class="bar">
      <button type="button" aria-label="Previous track" data-id="prev"><svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M2 2h2v12H2zM5 8l9-6v12z"/></svg></button>
      <button type="button" data-id="play">Play</button>
      <button type="button" aria-label="Next track" data-id="next"><svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M12 2h2v12h-2zM11 8L2 2v12z"/></svg></button>
      <label class="main">Vol <input class="main" type="range" data-id="volume" min="0" max="100" value="70" aria-label="Radio volume"></label>
    </div>
  </div>
</div>
<div class="bar section">
  <button data-id="shuffle" aria-pressed="false">Shuffle</button>
  <button data-id="repeat">Repeat all</button>
  <label>Fade <input class="mini" data-id="fade" type="range" min="0" max="12" value="2" aria-label="Crossfade duration"><span data-id="seconds">2s</span></label>
  <label title="A chime and a spoken station name where an offline voice is available"><input type="checkbox" data-id="idents"> Station IDs</label>
</div>
<div class="bar section">
  <select class="main" aria-label="Station" data-id="station"></select>
  <button data-id="new">+ Station</button>
  <button data-id="edit" disabled>Edit</button>
</div>
<div class="bar section" data-id="editor" hidden>
  <input class="main" type="text" data-id="name" maxlength="48" placeholder="Station name" aria-label="Station name">
  <button data-id="save">Save</button><button data-id="cancel">Cancel</button>
  <button class="red" data-id="delete">Delete</button>
</div>
<div class="bar drop">
  <span class="main note" data-id="status" role="status">Drop audio here or browse your device</span>
  <button data-id="files">+ Files</button>
  <button data-id="folder">+ Folder</button>
  <input hidden type="file" data-id="chooseFiles" accept="audio/*,.m4a,.flac,.ogg,.aac,.mp3,.wav,.opus" multiple>
  <input hidden type="file" data-id="chooseFolder" webkitdirectory multiple>
</div>
<div class="bar section">
  <input class="main" type="search" data-id="search" aria-label="Search music" placeholder="Find a song or artist">
  <button data-id="add" hidden>Add songs</button>
  <small data-id="count"></small>
</div>
<div class="list" data-id="list"></div>
<div class="note" data-id="privacy">Your music stays in this browser. Removing a song here leaves the original file intact.</div>`

export function radioUI(hostElement, notify = () => {}) {
  const root = document.createElement('div')
  root.className = 'rteFm'
  root.innerHTML = panel
  hostElement.replaceChildren(root)
  const ui = Object.fromEntries([...root.querySelectorAll('[data-id]')].map((el) => [el.dataset.id, el]))
  const songs = new Map(),
    temp = new Map(),
    history = []
  const config = {
    station: 0,
    stations: [],
    volume: 0.7,
    fade: 2,
    repeat: 1,
    shuffle: false,
    idents: false,
    current: '',
    offset: 0,
  }
  const station = () => config.stations.find((s) => s.id === config.station)
  const queue = () => station()?.songs || [...songs.keys()]
  const song = () => songs.get(config.current)
  let db,
    storageWarned = false,
    importing = false,
    editing = false,
    adding = false,
    pageSize = 60,
    coverURL
  let a = new Audio(),
    b = new Audio(),
    loading = false,
    token = 0,
    fadeTimer = 0,
    prefetched = '',
    announcement
  const active = () => !a.paused && !a.ended
  const status = (text) => {
    ui.status.textContent = text
  }
  const warn = () => {
    if (storageWarned) return
    storageWarned = true
    ui.privacy.textContent =
      'Storage is unavailable or full. Unsaved music and changes will last only in this tab.'
    notify('Radio storage unavailable. You can still play music this session.')
  }
  const persist = () => {
    if (db) write(db, [['settings', 'radio', config]]).catch(warn)
  }
  const ready = (async () => {
    try {
      db = await openLibrary()
      const [rows, settings] = await Promise.all([read(db, 'tracks'), read(db, 'settings', 'radio')])
      for (const item of rows) songs.set(item.id, item)
      if (settings) Object.assign(config, settings)
      config.stations.forEach((s) => (s.songs = s.songs.filter((id) => songs.has(id))))
      if (!station()) config.station = 0
      if (!song()) config.current = ''
    } catch {
      db = null
      warn()
    }
    refresh()
  })()
  function refresh() {
    ui.station.replaceChildren(new Option('All music', 0), ...config.stations.map((s) => new Option(s.name, s.id)))
    ui.station.value = config.station
    ui.edit.disabled = !station()
    ui.add.hidden = !station()
    ui.add.textContent = adding ? 'Done' : 'Add songs'
    ui.shuffle.setAttribute('aria-pressed', String(config.shuffle))
    ui.repeat.textContent = ['Repeat off', 'Repeat all', 'Repeat one'][config.repeat]
    ui.volume.value = Math.round(config.volume * 100)
    ui.fade.value = config.fade
    ui.seconds.textContent = config.fade + 's'
    ui.idents.checked = config.idents
    drawList()
    drawPlayer()
  }
  function drawPlayer() {
    const current = song()
    ui.badge.textContent = station()?.name || 'Personal radio'
    ui.now.textContent = current?.title || (songs.size ? 'Choose a track' : 'Choose your music')
    ui.artist.textContent = current ? current.artist || current.file : 'Play local audio while you drive.'
    ui.play.textContent = active() ? 'Pause' : 'Play'
    ui.elapsed.textContent = clock(a.currentTime || config.offset || 0)
    ui.duration.textContent = clock(a.duration)
    ui.seek.value = Number.isFinite(a.duration) && a.duration ? Math.round((a.currentTime / a.duration) * 1000) : 0
    ui.seek.disabled = !Number.isFinite(a.duration)
  }
  function drawList() {
    const filter = ui.search.value.trim().toLowerCase()
    const list = adding ? [...songs.keys()] : queue()
    const matches = filter
      ? list.filter((id) => {
          const t = songs.get(id)
          return (t.title + ' ' + t.artist + ' ' + t.file).toLowerCase().includes(filter)
        })
      : list
    ui.count.textContent = matches.length + (matches.length === 1 ? ' track' : ' tracks')
    const scroll = ui.list.scrollTop
    const fragment = document.createDocumentFragment()
    if (!matches.length) {
      const note = document.createElement('div')
      note.className = 'empty'
      note.textContent = filter
        ? 'No matching tracks.'
        : !songs.size
          ? 'MP3, WAV, OGG, FLAC, M4A and AAC where supported.'
          : 'Choose Add songs or import music to fill this station.'
      fragment.append(note)
    }
    for (const id of matches.slice(0, pageSize)) {
      const track = songs.get(id),
        row = document.createElement('div')
      row.className = 'row' + (id === config.current ? ' selected' : '')
      const btn = (text, label, fn) => {
        const el = document.createElement('button')
        el.type = 'button'
        el.textContent = text
        el.setAttribute('aria-label', label)
        el.title = label
        el.onclick = fn
        row.append(el)
        return el
      }
      const action = () => {
        if (adding) {
          const list = station().songs,
            idx = list.indexOf(id)
          if (idx >= 0) list.splice(idx, 1)
          else list.push(id)
          queueChanged()
          return
        }
        if (id === config.current) toggle()
        else play(id)
      }
      if (adding) {
        const cb = document.createElement('input')
        cb.type = 'checkbox'
        cb.checked = station().songs.includes(id)
        cb.setAttribute('aria-label', 'Include ' + track.title)
        cb.onchange = action
        row.append(cb)
      }
      const playButton = btn('', track.title, action)
      playButton.className = 'main track'
      const title = document.createElement('span'),
        by = document.createElement('small')
      title.className = 'clip'
      title.textContent = track.title
      by.className = 'clip'
      by.textContent = (track.artist || track.file) + (temp.has(id) ? ' · Session only' : '')
      playButton.append(title, by)
      if (station() && !adding) {
        for (const d of [-1, 1]) {
          const move = btn(d < 0 ? '↑' : '↓', d < 0 ? 'Move up' : 'Move down', () => {
            const ids = station().songs,
              i = ids.indexOf(id)
            if (i + d < 0 || i + d >= ids.length) return
            ;[ids[i + d], ids[i]] = [ids[i], ids[i + d]]
            queueChanged()
          })
          move.disabled = d < 0 ? list[0] === id : list.at(-1) === id
        }
      }
      if (!adding)
        btn('×', station() ? 'Remove from station' : 'Remove from browser', async () => {
          if (station()) station().songs = station().songs.filter((k) => k !== id)
          else {
            if (
              !confirm(
                'Remove “' +
                  track.title +
                  '” from this browser and all stations? Your source file stays on your device.',
              )
            )
              return
            if (!temp.has(id) && db)
              try {
                await write(db, [
                  ['tracks', id],
                  ['audio', id],
                ])
              } catch {
                notify('Unable to remove saved track.')
                return
              }
            for (const s of config.stations) s.songs = s.songs.filter((k) => k !== id)
            songs.delete(id)
            temp.delete(id)
          }
          queueChanged()
        })
      fragment.append(row)
    }
    if (matches.length > pageSize) {
      const more = document.createElement('button')
      more.type = 'button'
      more.textContent = 'Show more'
      more.onclick = () => {
        pageSize += 60
        drawList()
      }
      fragment.append(more)
    }
    ui.list.replaceChildren(fragment)
    ui.list.scrollTop = scroll
  }
  function queueChanged() {
    invalidateBuffer()
    if (config.current && !queue().includes(config.current)) stop()
    refresh()
    persist()
  }
  async function importFiles(files) {
    if (importing) {
      notify('An import is in progress.')
      return
    }
    const playable = [...files].filter((f) => f.type.startsWith('audio/') || accepts.test(f.name))
    if (!playable.length) {
      status('No compatible audio files found.')
      return
    }
    importing = true
    const destination = station()
    let added = 0,
      unreadable = 0,
      persisted = 0
    try {
      await ready
      for (let n = 0; n < playable.length; n++) {
        const file = playable[n]
        status('Reading ' + (n + 1) + ' of ' + playable.length + '…')
        const id = file.name + '|' + file.size + '|' + file.lastModified
        if (!songs.has(id)) {
          let tags
          try {
            tags = await inspect(file)
          } catch {
            unreadable++
            continue
          }
          const item = {
            id,
            file: file.name,
            title: tags.title || file.name.replace(/\.[^.]+$/, ''),
            artist: tags.artist || '',
          }
          try {
            if (!db) throw Error()
            await write(db, [
              ['tracks', id, item],
              ['audio', id, file],
            ])
            persisted++
          } catch {
            temp.set(id, file)
            warn()
          }
          songs.set(id, item)
          added++
        }
        if (destination && !destination.songs.includes(id)) destination.songs.push(id)
        if (n % 30 === 0) {
          drawList()
          persist()
        }
      }
    } finally {
      importing = false
      persist()
      refresh()
    }
    status(
      added +
        ' added · ' +
        persisted +
        ' saved' +
        (unreadable ? ' · ' + unreadable + ' unreadable' : '') +
        (!added && !unreadable ? ' · Already in library' : ''),
    )
  }

  function release(deck) {
    deck.pause()
    deck.onended = deck.ontimeupdate = deck.onerror = deck.onloadedmetadata = null
    if (deck.src) {
      URL.revokeObjectURL(deck.src)
      deck.removeAttribute('src')
      deck.load()
    }
  }
  function invalidateBuffer() {
    clearInterval(fadeTimer)
    fadeTimer = 0
    release(b)
    prefetched = ''
    a.volume = config.volume
  }
  function clearArt() {
    if (coverURL) URL.revokeObjectURL(coverURL)
    coverURL = ''
    ui.art.removeAttribute('src')
    ui.art.hidden = true
  }
  function stop() {
    token++
    loading = false
    release(a)
    invalidateBuffer()
    clearArt()
    config.current = ''
    config.offset = 0
    history.length = 0
    drawPlayer()
  }
  function nextID(auto = false) {
    const ids = queue(),
      i = ids.indexOf(config.current)
    if (!ids.length) return ''
    if (auto && config.repeat === 2 && i >= 0) return ids[i]
    if (config.shuffle && ids.length > 1) {
      let n = Math.floor(Math.random() * (ids.length - 1))
      if (i >= 0 && n >= i) n++
      return ids[n]
    }
    return ids[i + 1] || (!auto || config.repeat === 1 ? ids[0] : '')
  }
  const getFile = (id) => temp.get(id) || read(db, 'audio', id)
  async function prime(seq) {
    if (seq !== token || prefetched || fadeTimer || !active()) return
    const id = nextID(true)
    if (!id) return
    prefetched = id
    try {
      const file = await getFile(id)
      if (seq !== token || prefetched !== id || b.src) return
      b.src = URL.createObjectURL(file)
      b.preload = 'auto'
      b.load()
    } catch {
      if (seq === token) prefetched = ''
    }
  }
  function transition(seconds) {
    const initial = b.currentTime
    a.volume = 0
    fadeTimer = setInterval(() => {
      const f = Math.min(1, Math.max(0, (b.currentTime - initial) / seconds))
      a.volume = config.volume * Math.sin((f * Math.PI) / 2)
      b.volume = config.volume * Math.cos((f * Math.PI) / 2)
      if (f >= 0.999 || b.ended || a.paused) {
        invalidateBuffer()
        prime(token)
      }
    }, 44)
  }
  async function play(id, offset = 0, fade = 0) {
    if (!id || !songs.has(id)) {
      notify('Add a song to this station first.')
      return
    }
    if (config.current && config.current !== id && history.length < 200) history.push(config.current)
    if (history.length >= 200) history.splice(0, 60)
    const seq = ++token
    loading = true
    const primed = prefetched === id && !!b.src
    if (primed) {
      const previous = a
      a = b
      b = previous
      prefetched = ''
      b.onended = b.ontimeupdate = b.onloadedmetadata = b.onerror = null
      if (!fade) release(b)
    } else {
      invalidateBuffer()
      release(a)
      fade = 0
    }
    clearArt()
    config.current = id
    config.offset = offset
    const failed = () => {
      if (seq !== token) return
      loading = false
      invalidateBuffer()
      drawPlayer()
      status('Cannot play this file. Check the format or import it again.')
      notify('Track unavailable or unsupported. Try Next.')
    }
    try {
      const file = await getFile(id)
      if (seq !== token) return
      if (!primed) a.src = URL.createObjectURL(file)
      a.volume = fade ? 0 : config.volume
      const deck = a
      deck.onerror = failed
      deck.onloadedmetadata = () => {
        if (seq === token) drawPlayer()
      }
      if (offset > 0) deck.currentTime = offset
      deck.onended = () => {
        if (seq !== token) return
        const next = nextID(true)
        if (next) play(prefetched || next)
        else {
          config.offset = 0
          persist()
          drawPlayer()
        }
      }
      deck.ontimeupdate = () => {
        if (seq !== token) return
        config.offset = deck.currentTime
        drawPlayer()
        const gap = deck.duration - deck.currentTime
        if (!prefetched && !loading && gap < Math.max(8, config.fade + 5)) prime(seq)
        if (
          config.fade &&
          gap > 0 &&
          gap < Math.min(config.fade, deck.duration * 0.42) &&
          !loading &&
          b.readyState >= 3 &&
          prefetched &&
          !fadeTimer &&
          active()
        ) {
          play(prefetched, 0, gap)
        }
      }
      inspect(file, true)
        .then(({ art }) => {
          if (art && seq === token) {
            ui.art.src = coverURL = URL.createObjectURL(art)
            ui.art.hidden = false
            ui.art.onerror = () => {
              ui.art.hidden = true
            }
          }
        })
        .catch(() => {})
      await deck.play()
      if (seq !== token) return
      if (fade) transition(fade)
      loading = false
      drawPlayer()
      drawList()
      persist()
    } catch {
      failed()
    }
  }
  async function toggle() {
    await ready
    if (active()) {
      a.pause()
      invalidateBuffer()
      config.offset = a.currentTime
      drawPlayer()
      persist()
    } else if (a.src && !a.error && !a.ended) {
      try {
        await a.play()
        drawPlayer()
      } catch {
        notify('Press Play to resume.')
      }
    } else play(config.current || nextID(), a.ended ? 0 : config.offset)
  }
  async function next() {
    await ready
    play(config.shuffle && prefetched && prefetched !== config.current ? prefetched : nextID())
  }
  async function prev() {
    await ready
    const ids = queue()
    if (config.shuffle && history.length) {
      const id = history.pop()
      if (ids.includes(id)) {
        config.current = ''
        play(id)
        return
      }
    }
    play(ids[ids.indexOf(config.current) - 1] || ids.at(-1))
  }
  function identify() {
    if (!config.idents) return
    try {
      announcement ??= new AudioContext()
      announcement.resume()
      const now = announcement.currentTime
      ;[392, 523.25, 659.25].forEach((hz, k) => {
        const osc = announcement.createOscillator(),
          gain = announcement.createGain(),
          start = now + k * 0.11
        osc.frequency.value = hz
        osc.connect(gain).connect(announcement.destination)
        gain.gain.setValueAtTime(0.0001, start)
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, config.volume * 0.09), start + 0.012)
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.44)
        osc.start(start)
        osc.stop(start + 0.46)
      })
      const voice = speechSynthesis.getVoices().find((v) => v.localService && v.lang.startsWith('en'))
      if (voice) {
        const text = new SpeechSynthesisUtterance('You are listening to ' + (station()?.name || 'Route radio'))
        text.voice = voice
        text.volume = config.volume
        speechSynthesis.speak(text)
      }
    } catch {
      /* Device may have no local speech voice. */
    }
  }
  function selectStation(id) {
    const playing = active()
    stop()
    config.station = id
    adding = false
    ui.editor.hidden = true
    ui.search.value = ''
    refresh()
    persist()
    identify()
    if (playing && queue().length) play(nextID())
  }
  ui.station.onchange = () => selectStation(+ui.station.value)
  function editor(edit) {
    editing = edit
    ui.editor.hidden = false
    ui.delete.hidden = !edit
    ui.name.value = edit ? station().name : ''
    ui.name.focus()
    ui.name.select()
  }
  ui.new.onclick = () => editor(false)
  ui.edit.onclick = () => editor(true)
  ui.cancel.onclick = () => {
    ui.editor.hidden = true
  }
  ui.save.onclick = () => {
    const name = ui.name.value.trim()
    if (!name) {
      ui.name.focus()
      return
    }
    if (editing) {
      station().name = name
      ui.editor.hidden = true
      refresh()
      persist()
    } else {
      const id = Date.now()
      config.stations.push({ id, name, songs: [] })
      selectStation(id)
      adding = !!songs.size
      refresh()
    }
  }
  ui.delete.onclick = () => {
    if (!confirm('Delete this station? Songs stay in All music.')) return
    config.stations = config.stations.filter((s) => s.id !== config.station)
    selectStation(0)
  }
  ui.name.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      ui.save.click()
    }
  }
  ui.add.onclick = () => {
    adding = !adding
    pageSize = 60
    ui.search.value = ''
    refresh()
  }
  ui.search.oninput = () => {
    pageSize = 60
    ui.list.scrollTop = 0
    drawList()
  }
  ui.files.onclick = () => ui.chooseFiles.click()
  ui.folder.onclick = () => ui.chooseFolder.click()
  for (const chooser of [ui.chooseFiles, ui.chooseFolder]) {
    chooser.onchange = () => {
      importFiles([...chooser.files])
      chooser.value = ''
    }
  }
  root.ondragover = (e) => {
    e.preventDefault()
    root.classList.add('drag')
  }
  root.ondragleave = () => root.classList.remove('drag')
  root.ondrop = async (e) => {
    e.preventDefault()
    root.classList.remove('drag')
    const entries = [...e.dataTransfer.items].map((item) => item.webkitGetAsEntry?.()).filter(Boolean)
    try {
      await importFiles(entries.length ? await dropFiles(entries) : [...e.dataTransfer.files])
    } catch {
      notify('Unable to read the drop. Try Files or Folder instead.')
    }
  }
  ui.prev.onclick = prev
  ui.next.onclick = next
  ui.play.onclick = toggle
  ui.repeat.onclick = () => {
    config.repeat = (config.repeat + 1) % 3
    queueChanged()
  }
  ui.shuffle.onclick = () => {
    config.shuffle = !config.shuffle
    queueChanged()
  }
  ui.idents.onchange = () => {
    config.idents = ui.idents.checked
    persist()
    identify()
  }
  ui.volume.oninput = () => {
    config.volume = +ui.volume.value / 100
    if (!fadeTimer) a.volume = config.volume
  }
  ui.fade.oninput = () => {
    config.fade = +ui.fade.value
    ui.seconds.textContent = config.fade + 's'
  }
  ui.volume.onchange = ui.fade.onchange = persist
  ui.seek.oninput = () => {
    if (Number.isFinite(a.duration)) {
      invalidateBuffer()
      config.offset = a.currentTime = (+ui.seek.value * a.duration) / 1000
      drawPlayer()
    }
  }
  ui.seek.onchange = persist
  window.addEventListener('pagehide', persist)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) persist()
  })
  return {
    toggle,
    next,
    prev,
    get title() {
      return song()?.title || ''
    },
    get playing() {
      return active()
    },
  }
}
