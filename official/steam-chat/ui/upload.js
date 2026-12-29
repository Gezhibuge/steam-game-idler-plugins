// Sends a picture the way Steam's own chat does: ask where to put it, put it there, say it's done.

import { t } from '../translate.js'

const CHAT = 'https://steamcommunity.com/chat'
const MOST = 10 * 1024 * 1024
export const KINDS = ['image/png', 'image/jpeg', 'image/gif']

export function checkPicture(file) {
  if (!KINDS.includes(file.type)) throw new Error(t('Steam takes PNG, JPG and GIF pictures.'))
  if (file.size > MOST) throw new Error(t('That picture is over 10 MB, the most Steam takes.'))
}

async function ask(step, fields) {
  const response = await sgi.steam.fetch(`${CHAT}/${step}/?l=english`, {
    method: 'POST',
    headers: { origin: 'https://steamcommunity.com', referer: `${CHAT}/` },
    body: new URLSearchParams({ sessionid: '{sessionid}', l: 'english', ...fields }),
  })
  const answer = await response.json().catch(() => ({}))
  if (answer.success !== 1) throw new Error(answer.message || t('Steam didn\u2019t take the picture.'))
  return answer
}

/** Steam sends the message itself, so it arrives like any other. */
export async function sendPicture(chat, file) {
  checkPicture(file)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const size = await createImageBitmap(file)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', bytes))
  const about = {
    file_name: file.name || 'picture.png',
    file_sha: [...hash].map(byte => byte.toString(16).padStart(2, '0')).join(''),
    file_image_width: size.width,
    file_image_height: size.height,
    file_type: file.type,
  }
  size.close()

  const { result, timestamp, hmac } = await ask('beginfileupload', { ...about, file_size: bytes.length })
  const put = await sgi.fetch(`https://${result.url_host}${result.url_path}`, {
    method: 'PUT',
    headers: Object.fromEntries(result.request_headers.map(({ name, value }) => [name, value])),
    body: bytes,
  })
  if (!put.ok) throw new Error(t('The picture couldn\u2019t be uploaded.'))

  const [group, room] = chat.split('/')
  await ask('commitfileupload', {
    ...about,
    ...(room ? { chat_group_id: group, chat_id: room } : { friend_steamid: chat }),
    success: 1,
    ugcid: result.ugcid,
    timestamp,
    hmac,
    spoiler: 0,
  })
}
