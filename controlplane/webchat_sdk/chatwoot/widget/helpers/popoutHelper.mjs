// GENERATED from components/chatwoot/app/javascript/widget/helpers/popoutHelper.js (chatwoot/chatwoot at 8d35314b3a0f, MIT)
// by webui/scripts/gen_chatwoot.mjs, which only points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
import { buildPopoutURL } from './urlParamsHelper.mjs';

export const popoutChatWindow = (
  origin,
  websiteToken,
  locale,
  conversationCookie
) => {
  try {
    const windowUrl = buildPopoutURL({
      origin,
      websiteToken,
      locale,
      conversationCookie,
    });
    const popoutWindow = window.open(
      windowUrl,
      `webwidget_session_${websiteToken}`,
      'resizable=off,width=400,height=600'
    );
    popoutWindow.focus();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.log(err);
  }
};
