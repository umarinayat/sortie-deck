// Attachments: images and documents for a mission. Add them with the paperclip, by dropping them
// on the chat, or by pasting a screenshot. Each uploads at once; Send waits for the uploads. The
// agent gets the files' paths with its mission and opens them itself.
const MAX_SIZE = 20 * 1024 * 1024
const MAX_FILES = 10
const TYPES = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'pdf', 'docx', 'xlsx', 'pptx', 'txt', 'md', 'csv', 'json', 'log', 'sql']
const IMAGES = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp'])
const TEXTS = new Set(['txt', 'md', 'csv', 'json', 'log', 'sql'])
// Windows paths to pictures that an agent wrote in its report, such as QA screenshots.
const PICTURE_PATH = /[A-Za-z]:[\\/][^\s"'<>|*?`]+?\.(?:png|jpe?g|gif|webp)\b/gi

const extOf = name => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? '').toLowerCase()
const kindOf = ext => (IMAGES.has(ext) ? 'image' : ext === 'pdf' ? 'pdf' : TEXTS.has(ext) ? 'text' : 'doc')
const BADGE = { pdf: 'PDF', docx: 'DOC', xlsx: 'XLS', pptx: 'PPT', csv: 'CSV', json: 'JSON', md: 'MD', log: 'LOG', sql: 'SQL', txt: 'TXT' }
const sizeText = bytes => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`)

export const initAttach = ctx => {
  const { $, esc, token, toast, agentOf, state } = ctx
  const at = { list: [], counter: 0, blobs: new Map(), loading: new Map() }

  /* Uploading */

  const upload = item => {
    item.status = 'uploading'
    item.promise = fetch('/api/uploads', {
      method: 'POST',
      headers: { 'x-deck-token': token, 'x-file-name': encodeURIComponent(item.name), 'content-type': item.file.type || 'application/octet-stream' },
      body: item.file,
    })
      .then(async response => {
        const data = await response.json().catch(() => ({}))

        if (!response.ok) {
          throw new Error(data.error ?? `Upload failed (${response.status}).`)
        }
        Object.assign(item, { status: 'ready', id: data.id })

        // The picture you picked is the one the chat will show: no need to fetch it back.
        if (item.preview) {
          at.blobs.set(data.id, item.preview)
        }
      })
      .catch(error => {
        Object.assign(item, { status: 'failed', note: error.message })
        toast({ agent: agentOf(state.selected), title: `${item.name} not attached`, text: error.message, isBad: true })
      })
      .finally(draw)
    draw()
  }

  const add = files => {
    for (const file of files) {
      const ext = extOf(file.name)

      if (at.list.length >= MAX_FILES) {
        toast({ agent: agentOf(state.selected), title: 'Too many files', text: `A mission takes ${MAX_FILES} files at most.`, isBad: true })

        break
      }

      if (!TYPES.includes(ext)) {
        toast({ agent: agentOf(state.selected), title: `${file.name} can't be attached`, text: 'Use an image, a PDF, a Word, Excel or PowerPoint file, or a text file.', isBad: true })

        continue
      }

      if (file.size > MAX_SIZE) {
        toast({ agent: agentOf(state.selected), title: `${file.name} is too big`, text: 'Files can be 20 MB at most.', isBad: true })

        continue
      }

      if (file.size === 0) {
        continue
      }
      at.counter += 1
      const item = { key: `a${at.counter}`, file, name: file.name, size: file.size, ext, kind: kindOf(ext), status: 'new', preview: IMAGES.has(ext) ? URL.createObjectURL(file) : '' }

      at.list.push(item)
      upload(item)
    }
  }

  /* The chips above the mission box */

  const chip = item =>
    `<div class="att ${esc(item.status)}" title="${esc(item.status === 'failed' ? item.note : item.name)}">${
      item.preview ? `<img src="${esc(item.preview)}" alt="">` : `<span class="att-badge ${esc(item.kind)}">${esc(BADGE[item.ext] ?? item.ext.toUpperCase())}</span>`
    }<span class="att-text"><b>${esc(item.name)}</b><small>${item.status === 'uploading' ? 'Uploading…' : item.status === 'failed' ? 'Not attached' : esc(sizeText(item.size))}</small></span><button class="att-x" type="button" data-unattach="${esc(item.key)}" aria-label="Remove ${esc(item.name)}">×</button></div>`

  function draw() {
    const box = $('files')

    box.hidden = at.list.length === 0
    box.innerHTML = at.list.map(chip).join('')
    $('send').classList.toggle('waiting', at.list.some(item => item.status === 'uploading'))
  }

  const remove = key => {
    const item = at.list.find(one => one.key === key)

    if (item?.preview && !at.blobs.has(item.id)) {
      URL.revokeObjectURL(item.preview)
    }
    at.list = at.list.filter(one => one.key !== key)
    draw()
  }

  // Send calls this: waits for the uploads, then gives the ids of the ones that made it.
  const ready = async () => {
    await Promise.all(at.list.map(item => item.promise))

    return at.list.filter(item => item.status === 'ready').map(item => item.id)
  }

  const clear = () => {
    at.list = []
    draw()
  }

  /* Files on the server, shown in the chat and the report */

  const blobOf = async url => {
    if (at.blobs.has(url)) {
      return at.blobs.get(url)
    }

    if (!at.loading.has(url)) {
      at.loading.set(
        url,
        fetch(url.startsWith('/') ? url : `/api/uploads/file?id=${encodeURIComponent(url)}`, { headers: { 'x-deck-token': token } })
          .then(response => {
            if (!response.ok) {
              throw new Error('gone')
            }

            return response.blob()
          })
          .then(blob => {
            const link = URL.createObjectURL(blob)

            at.blobs.set(url, link)

            return link
          })
          .finally(() => at.loading.delete(url)),
      )
    }

    return at.loading.get(url)
  }

  // Under your mission in the chat: its pictures, and a chip for each document.
  const filesHtml = op => {
    // Pictures first, then documents.
    const files = (Array.isArray(op.files) ? op.files : []).slice().sort((a, b) => Number(b.kind === 'image') - Number(a.kind === 'image'))

    if (files.length === 0) {
      return ''
    }

    return `<div class="att-sent">${files
      .map(file =>
        file.kind === 'image'
          ? `<button class="att-pic" type="button" data-open-file="${esc(file.id)}" data-name="${esc(file.name)}" title="${esc(file.name)}"><img data-file-img="${esc(file.id)}" alt="${esc(file.name)}"${at.blobs.has(file.id) ? ` src="${esc(at.blobs.get(file.id))}"` : ''}></button>`
          : `<button class="att-doc" type="button" data-open-file="${esc(file.id)}" data-name="${esc(file.name)}" data-kind="${esc(file.kind)}" title="Open ${esc(file.name)}"><span class="att-badge ${esc(file.kind)}">${esc(BADGE[extOf(file.name)] ?? 'FILE')}</span><span>${esc(file.name)}</span><small>${esc(sizeText(file.size))}</small></button>`,
      )
      .join('')}</div>`
  }

  // After a redraw: load the pictures the chat has not shown yet.
  const hydrate = root => {
    for (const img of root.querySelectorAll('img[data-file-img]:not([src])')) {
      const id = img.dataset.fileImg

      blobOf(id)
        .then(link => {
          for (const node of document.querySelectorAll(`img[data-file-img="${CSS.escape(id)}"]`)) {
            node.src = link
          }
        })
        .catch(() => img.closest('.att-pic')?.classList.add('gone'))
    }
  }

  // Under a report: the pictures it names, loaded from this PC through the deck.
  const reportGallery = (id, report) => {
    const body = $('sheet-body')
    const paths = [...new Set(String(report ?? '').match(PICTURE_PATH) ?? [])].slice(0, 12)

    if (!body || paths.length === 0 || body.querySelector('.report-pics')) {
      return
    }
    const box = document.createElement('div')

    box.className = 'report-pics'
    box.innerHTML = `<h4>Pictures in this report</h4><div class="report-grid">${paths
      .map(
        (one, index) =>
          `<button class="att-pic" type="button" data-open-pic="${index}" title="${esc(one)}"><img alt="${esc(one.split(/[\\/]/).pop())}"><small>${esc(one.split(/[\\/]/).pop())}</small></button>`,
      )
      .join('')}</div>`
    body.append(box)
    box.querySelectorAll('[data-open-pic]').forEach((button, index) => {
      const url = `/api/report/image?id=${encodeURIComponent(id)}&path=${encodeURIComponent(paths[index])}`

      button.dataset.url = url
      blobOf(url)
        .then(link => {
          button.querySelector('img').src = link
        })
        .catch(() => {
          button.classList.add('gone')
          button.title = `Not on this PC any more: ${paths[index]}`
        })
    })
  }

  // A click opens it: pictures, PDFs and text in a new tab; Office files download with their name.
  const open = async (key, name, kind) => {
    try {
      const link = await blobOf(key)

      if (['image', 'pdf', 'text'].includes(kind)) {
        window.open(link, '_blank', 'noopener')
      } else {
        const anchor = document.createElement('a')

        anchor.href = link
        anchor.download = name
        anchor.click()
      }
    } catch {
      toast({ agent: agentOf(state.selected), title: 'Could not open it', text: `${name} is not on the deck any more.`, isBad: true })
    }
  }

  /* Wiring */

  $('attach').addEventListener('click', () => $('attach-input').click())
  $('attach-input').addEventListener('change', event => {
    add([...event.target.files])
    event.target.value = ''
  })
  $('files').addEventListener('click', event => {
    const button = event.target.closest('[data-unattach]')

    if (button) {
      remove(button.dataset.unattach)
    }
  })
  document.addEventListener('click', event => {
    const file = event.target.closest('[data-open-file]')
    const pic = event.target.closest('[data-open-pic]')

    if (file) {
      void open(file.dataset.openFile, file.dataset.name, file.dataset.kind ?? 'image')
    } else if (pic && !pic.classList.contains('gone')) {
      void open(pic.dataset.url, pic.querySelector('small')?.textContent ?? 'picture', 'image')
    }
  })

  // A screenshot pasted into the mission box becomes an attachment.
  $('msg').addEventListener('paste', event => {
    const files = [...(event.clipboardData?.files ?? [])]

    if (files.length === 0) {
      return
    }
    event.preventDefault()
    const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')

    add(files.map((file, index) => (/^image\.\w+$/.test(file.name) || !file.name ? new File([file], `screenshot-${stamp}${index ? `-${index}` : ''}.${extOf(file.name) || 'png'}`, { type: file.type }) : file)))
  })

  // Files dropped anywhere on the chat.
  const chat = $('chat')
  let depth = 0
  const hasFiles = event => [...(event.dataTransfer?.types ?? [])].includes('Files')

  chat.addEventListener('dragenter', event => {
    if (hasFiles(event)) {
      depth += 1
      chat.classList.add('dropping')
    }
  })
  chat.addEventListener('dragleave', event => {
    if (hasFiles(event)) {
      depth = Math.max(0, depth - 1)
      chat.classList.toggle('dropping', depth > 0)
    }
  })
  chat.addEventListener('dragover', event => {
    if (hasFiles(event)) {
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
    }
  })
  chat.addEventListener('drop', event => {
    if (!hasFiles(event)) {
      return
    }
    event.preventDefault()
    depth = 0
    chat.classList.remove('dropping')
    add([...event.dataTransfer.files])
    $('msg').focus()
  })

  return { add, ready, clear, count: () => at.list.length, filesHtml, hydrate, reportGallery }
}
