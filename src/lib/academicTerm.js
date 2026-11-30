export function taipeiDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

function termStart(term) {
  return term?.starts_on || term?.startsOn || ''
}

function termEnd(term) {
  return term?.ends_on || term?.endsOn || ''
}

export function pickDefaultAcademicTermId(terms = [], today = taipeiDateString()) {
  const sortedTerms = [...terms].sort((left, right) => termStart(left).localeCompare(termStart(right)))
  const current = sortedTerms.find((term) => today >= termStart(term) && today <= termEnd(term))
  if (current) return current.id
  const upcoming = sortedTerms.find((term) => termStart(term) > today)
  return upcoming?.id || sortedTerms.at(-1)?.id || ''
}

export function academicTermReferenceDate(term, today = taipeiDateString()) {
  const startsOn = termStart(term)
  const endsOn = termEnd(term)
  if (!startsOn || !endsOn) return today
  if (today < startsOn) return startsOn
  if (today > endsOn) return endsOn
  return today
}

export function isAcademicTermEnded(term, today = taipeiDateString()) {
  const endsOn = termEnd(term)
  return Boolean(endsOn && today > endsOn)
}
