// GENERATED from components/chatwoot/app/javascript/shared/helpers/CustomEventHelper.js (chatwoot/chatwoot at 8d35314b3a0f, MIT)
// by webui/scripts/gen_chatwoot.mjs, which only points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
export const createEvent = ({ eventName, data = null }) => {
  let event;
  if (typeof window.CustomEvent === 'function') {
    event = new CustomEvent(eventName, { detail: data });
  } else {
    event = document.createEvent('CustomEvent');
    event.initCustomEvent(eventName, false, false, data);
  }
  return event;
};

export const dispatchWindowEvent = ({ eventName, data }) => {
  const event = createEvent({ eventName, data });
  window.dispatchEvent(event);
};
