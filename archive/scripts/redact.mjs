// Hides the contact details people signed their work with (email addresses, phone, ICQ and Skype numbers, VK profile
// links) in everything the archive writes about a pack. The packs themselves are left as they are.

const TLD = 'ru|ua|by|com|net|org|hu|cz|kz|pl|info|su|biz|fm|it|de|tv'
const EMAIL = new RegExp(`[\\w.!+-]+\\s?@\\s?[\\w-]+(?:\\.[\\w-]+)*\\.(?:${TLD}|${TLD.toUpperCase()})(?![a-z])`, 'g')
// A mail service without its ending is an address too ("name@gmail -ra", Hungarian for "to name@gmail").
const SERVICE = /[\w.!+-]{2,}\s?@\s?(?:gmail|hotmail|freemail|citromail|yandex|rambler|yahoo|vipmail)(?![\w.])(?:\s?-ra\b)?/gi
const MESSENGER = /(icq|\buin|асько?а?|skype)([^\d\n]{0,4})\d[\d-]{4,}/gi
const PHONE = /(?<![\d.])(?:\+\d{10,13}|[78]9\d{9}|[78][\s(-]+9\d{2}[\s)-]+\d{3}[\s-]?\d{2}[\s-]?\d{2})(?!\d)/g
const PROFILE = /(?:https?:\/\/)?(?:www\.|m\.)?vk\.com\/id\d+/gi

export const redact = (text) =>
  text.replace(EMAIL, '[email]').replace(SERVICE, '[email]').replace(MESSENGER, '$1$2[number]').replace(PHONE, '[phone]').replace(PROFILE, '[profile]')

/** A league's track names: some people spread "ICQ" and the number over two tracks. */
export const redactNames = (names) =>
  names.map((name, i) => (i > 0 && /icq/i.test(names[i - 1]) && /^\D{0,3}\d[\d-]{4,}\D{0,3}$/.test(name) ? '[number]' : redact(name)))
