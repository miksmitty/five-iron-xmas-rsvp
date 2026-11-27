// ---------------------------------------------------------------------------
// EVENT DETAILS — PLACEHOLDERS. Edit these before sending the link round.
// Each value can also be overridden with an environment variable.
// ---------------------------------------------------------------------------
module.exports = {
  // Shown under the main heading.
  name: process.env.EVENT_NAME || 'The Christmas Party at Five Iron Golf',

  // ISO-8601 with UTC offset, e.g. '2026-12-17T18:00:00+00:00'.
  // Leave as null to show "Date to be announced" and hide the countdown.
  startsAt: process.env.EVENT_STARTS_AT || null,

  // Free text shown as-is.
  venue: process.env.EVENT_VENUE || 'Five Iron Golf — location to be confirmed',
  address: process.env.EVENT_ADDRESS || '',

  // Optional line such as 'Please reply by Friday 4 December'.
  rsvpBy: process.env.EVENT_RSVP_BY || '',
};
