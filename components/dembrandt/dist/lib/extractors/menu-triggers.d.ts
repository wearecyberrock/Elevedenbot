/**
 * Elements that toggle a panel via JS (megamenus, dropdowns) rather than pure
 * CSS :hover. Pure :hover menus close when the pointer leaves and cannot be held
 * open for a batch re-scan, so they are deliberately excluded.
 */
export declare const MENU_TRIGGER_SELECTOR: string;
/**
 * "Next" controls of common carousel/slider libraries. Clicking these advances
 * the carousel so lazily-rendered or off-screen slides mount and their colours
 * become visible to a re-scan. Labelled brand colours were observed inside
 * `swiper-slide` elements, so carousel internals carry real brand identity.
 * Covers Swiper, Slick, Bootstrap, Splide, Glide, Flickity and ARIA carousels.
 */
export declare const CAROUSEL_NEXT_SELECTOR: string;
/**
 * True when clicking the element is safe — it will not navigate away and
 * destroy the page execution context. Anchors with a real href navigate; a
 * missing href, "#", or an in-page fragment ("#section") does not.
 *
 * @param {string} tagName lowercased or uppercased tag name
 * @param {string | null | undefined} href the href attribute, if any
 * @returns {boolean}
 */
export declare function isSafeMenuTrigger(tagName: string, href: string | null | undefined): boolean;
