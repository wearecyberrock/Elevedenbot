// GENERATED from components/chatwoot/app/javascript/sdk/settingsHelper.js (chatwoot/chatwoot at d4433cfe1bee, MIT)
// by webui/scripts/gen_chatwoot.mjs, which only points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
import { BUBBLE_DESIGN, DARK_MODE, WIDGET_DESIGN } from './constants.mjs';

export const getBubbleView = type =>
  BUBBLE_DESIGN.includes(type) ? type : BUBBLE_DESIGN[0];

export const isExpandedView = type => getBubbleView(type) === BUBBLE_DESIGN[1];

export const getWidgetStyle = style =>
  WIDGET_DESIGN.includes(style) ? style : WIDGET_DESIGN[0];

export const isFlatWidgetStyle = style => style === 'flat';

export const getDarkMode = darkMode =>
  DARK_MODE.includes(darkMode) ? darkMode : DARK_MODE[0];
