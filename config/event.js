// ---------------------------------------------------------------------------
// EVENT DETAILS. The venue and address are still PLACEHOLDERS: edit them
// before sending the link round.
// Each value can also be overridden with an environment variable.
// ---------------------------------------------------------------------------
module.exports = {
  // Shown under the main heading.
  name: process.env.EVENT_NAME || 'The Christmas Party at Five Iron Golf',

  // Local date and time of the event, 'YYYY-MM-DDTHH:MM:SS'. With no UTC offset
  // it reads as 5:30pm on everyone's own clock, which is right for an event
  // people attend in person. Add an offset (e.g. '+00:00') to pin the zone.
  // Set to null to show "Date to be announced" and hide the countdown.
  startsAt: process.env.EVENT_STARTS_AT || '2026-12-15T17:30:00',

  // Free text shown as-is.
  venue: process.env.EVENT_VENUE || 'Five Iron Golf — location to be confirmed',
  address: process.env.EVENT_ADDRESS || '',

  // Optional line such as 'Please reply by Friday 4 December'.
  rsvpBy: process.env.EVENT_RSVP_BY || '',
};
