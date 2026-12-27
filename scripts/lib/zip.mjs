// A small zip writer and reader, so nothing here depends on a package that could change under us.
// The same files always give the same bytes: names are sorted and there are no dates.
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib'

export function writeZip(files) {
  const entries = Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))
  const parts = []
  const directory = []
  let offset = 0
  for (const [name, contents] of entries) {
    const nameBytes = Buffer.from(name)
    const packed = deflateRawSync(contents, { level: 9 })
    const deflated = packed.length < contents.length
    const body = deflated ? packed : contents
    const common = Buffer.alloc(26)
    common.writeUInt16LE(20, 0) // version needed
    common.writeUInt16LE(0x0800, 2) // names are UTF-8
    common.writeUInt16LE(deflated ? 8 : 0, 4)
    common.writeUInt16LE(0, 6) // time
    common.writeUInt16LE(0x21, 8) // 1 January 1980, the earliest date a zip can hold
    common.writeUInt32LE(crc32(contents), 10)
    common.writeUInt32LE(body.length, 14)
    common.writeUInt32LE(contents.length, 18)
    common.writeUInt16LE(nameBytes.length, 22)
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), common, nameBytes, body)
    const tail = Buffer.alloc(14)
    tail.writeUInt32LE(offset, 10)
    directory.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, tail, nameBytes)
    offset += 4 + common.length + nameBytes.length + body.length
  }
  const listing = Buffer.concat(directory)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 0, 'latin1')
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(listing.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, listing, end])
}

export function readZip(zip, { maxBytes = 100 * 1024 * 1024, maxFiles = 2000 } = {}) {
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'))
  if (end < 0) throw new Error("this isn't a zip")
  const count = zip.readUInt16LE(end + 10)
  if (count > maxFiles) throw new Error('the zip has too many files')
  let at = zip.readUInt32LE(end + 16)
  let left = maxBytes
  const files = {}
  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error('the zip is damaged')
    const method = zip.readUInt16LE(at + 10)
    const packedSize = zip.readUInt32LE(at + 20)
    const nameLength = zip.readUInt16LE(at + 28)
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength)
    const local = zip.readUInt32LE(at + 42)
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    const body = zip.subarray(start, start + packedSize)
    const contents =
      method === 8 ? inflateRawSync(body, { maxOutputLength: left + 1 }) : Buffer.from(body)
    left -= contents.length
    if (left < 0) throw new Error('the zip unpacks to too much')
    if (Object.hasOwn(files, name)) throw new Error(`the zip has "${name}" twice`)
    files[name] = contents
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  return files
}
