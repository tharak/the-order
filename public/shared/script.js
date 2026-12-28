// What Captain Umber says, and when.
export const LINES = {
  landing: 'The Cast stand ready, Warden. Every one of them will follow your bell.',
  orders: 'The Hush hold two bells down here. Retake the harbour bell or the kiln bell first, as you like.',
  hold: 'Stay by the bell until it wakes! We will keep them off you.',
  nests: 'Their nests feed on the kiln heat. Break all of them.',
  nestsGone: 'The last nest is dust. Ring it, Warden.',
  bell0: 'The harbour bell! I am leaving two of ours to guard it.',
  bell1: 'The kilns are ours again. Fresh clay is on its way to you, and two stay here.',
  pickets: 'I have posted pickets on every road back to your ship. Only the chapel on the hill is left.',
  post: 'Point where you want more of us, and give the word. Each of us will stand there until you say otherwise.',
  raid: 'The Hush want a bell back! Let us hope we left enough there.',
  fell: 'We have lost a bell. It has to be rung again before the chapel will wake.',
  frozen: 'This one is frozen in salt. It will not wake until the other two have rung.',
  cantor: 'Something is singing in there. Stand clear of it when it draws breath!',
  cantorGone: 'It is quiet. Go on, Warden. This one is yours to ring.',
  carried: 'We carried you out, Warden. We always will.',
  triumph: 'Eight bells. The valley is free. It has been an honour to serve you.',
  order: 'That is a ninth. Who is ringing a ninth bell?',
  run: 'Warden. I cannot hold my hands still. Run.',
  escape: 'Nobody answers your bell any more. The more of them you posted, the more will come.',
  umber: 'Not one step further. Please. I can hear myself doing this.',
  umberFalls: 'It stopped. I do not know for how long. Go, I will hold them.',
  castoff: 'Hold the deck until the ship is clear!',
};
/** Lines without a speaker: the captain is no longer at your side. */
export const NARRATED = new Set(['escape', 'castoff']);
