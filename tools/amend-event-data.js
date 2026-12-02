/**
 * Amend extracted event data to account for information that
 * cannot be reliably extracted by reffy
 * or need other web platform information to match our package goals
 *
 * node tools/amend-event-data.js [folder]
 * 
 * ... where:
 * - [folder] is the name of the folder that contains the data to parse
 * and update (default is "curated")
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadJSON } from './utils.js';
import { expandCrawlResult } from 'reffy';

const patches = {
  'IndexedDB-3': [
    {
      pattern: { type: "versionchange" },
      matched: 1,
      change: { interface: "IDBVersionChangeEvent" }
    },
    {
      pattern: { type: /^(blocked|upgradeneeded)$/},
      matched: 2,
      change: { interface: "IDBVersionChangeEvent", bubbles: false }
    },
    {
      add: {
        interface: "IDBVersionChangeEvent",
        bubbles: false,
        type: "success",
        targets: ["IDBOpenDBRequest"] ,
        src: { "href": "https://w3c.github.io/IndexedDB/#dom-idbfactory-deletedatabase" }
      }
    }
  ],
  'audio-session': [
    {
      pattern: { type: 'statechange' },
      matched: 1,
      change: { interface: 'Event' }
    }
  ],
  // The "autofill" event does not have an event dfn for now, and is defined
  // through "create an event". Crawler misses it as a result. Also, the spec
  // does not yet extend Document and Window to add `onautofill` attributes:
  // https://github.com/WICG/autofill-event/issues/29
  'autofill-event': [
    {
      add: {
        interface: 'AutofillEvent',
        type: 'autofill',
        bubbles: true,
        cancelable: false,
        targets: ['Document'],
        src: { href: 'https://wicg.github.io/autofill-event/#fire-an-autofill-event' }
      }
    }
  ],
  'background-fetch': [
    {
      pattern: { type: /^backgroundfetch(success|fail)$/ },
      matched: 2,
      change: { interface: "BackgroundFetchUpdateUIEvent" }
    },
    {
      pattern: { type: "backgroundfetchabort" },
      matched: 1,
      change: { interface: "BackgroundFetchEvent" }
    }

  ],
  'battery-status': [
    {
      pattern: { type: /^(charging(time)?change|dischargingtimechange|levelchange)$/ },
      matched: 4,
      change: { interface: "Event" }
    }
  ],
  'CSP3': [
    {
      pattern: { type: 'securitypolicyviolation' },
      matched: 1,
      change: { bubbles: true }
    }
  ],
  // Bubbles heuristic in Reffy is not smart enough to trap:
  // "bubbles and cancelable attributes set to false"
  // and incorrectly thinks occurence of "bubbles" means that the event bubbles.
  'captured-mouse-events': [
    {
      pattern: { type: 'capturedmousechange' },
      matched: 1,
      change: { bubbles: false }
    }
  ],
  // see https://github.com/w3c/clipboard-apis/issues/74
  'clipboard-apis': [
    {
      pattern: { type: /^(cut|paste|copy)$/ },
      matched: 3,
      change: {
        interface: "ClipboardEvent",
        targets: ["GlobalEventHandlers"],
        bubbles: true
      }
    },
    {
      pattern: { type: 'clipboardchange' },
      matched: 1,
      change: {
        targets: ["Window"]
      }
    }
  ],
  'compat': [
    {
      // https://compat.spec.whatwg.org/#windoworientation-interface says
      // that htmlbodyelement as a target is safari-only
      pattern: { type: 'orientationchange' },
      matched: 1,
      change: { targets: ['Window'] }
    }
  ],
  'cookiestore': [
    {
      pattern: { type: /^change$/ },
      matched: 1,
      change: { interface: "CookieChangeEvent" }
    }
  ],
  // Scroll events bubble or not, depending on target, crawl does not
  // capture that nuance given how the algorithm is currently written
  'cssom-view-1': [
    {
      pattern: { type: /^scroll(end)?$/ },
      matched: 2,
      change: {
        targets: [ "VisualViewport", "Element" ],
        bubbles: false
      }
    },
    {
      add: {
        type: "scroll",
        interface: "Event",
        bubbles: true,
        targets: [ "Document" ]
      }
    },
    {
      add: {
        type: "scrollend",
        interface: "Event",
        bubbles: true,
        targets: [ "Document" ]
      }
    }
  ],
  // pending resolution of https://github.com/w3c/csswg-drafts/issues/7603
  // and https://github.com/w3c/csswg-drafts/pull/7740
  // (note event type and interface name may change to use a verb in the present
  // tense as part of the resolution)
  'css-contain-2': [
    {
      pattern: { type: 'contentvisibilityautostatechange' },
      matched: 1,
      change: { interface: 'ContentVisibilityAutoStateChangeEvent' }
    }
  ],
  'css-font-loading-3': [
    {
      pattern: { type: /^loading/ },
      matched: 3,
      change: { interface: 'FontFaceSetLoadEvent' }
    }
  ],
  'css-nav-1': [
    {
      pattern: { interface: null },
      matched: 2,
      delete: true
    },
    {
      // may be fixed once https://github.com/w3c/csswg-drafts/issues/3380 gets fixed
      pattern: { type: /^nav(beforefocus|notarget)$/ },
      // fails because of https://github.com/w3c/csswg-drafts/pull/7443
      matched: 2,
      change: { targets: ['HTMLElement'] }
    }
  ],
  'css-scroll-snap-2': [
    // deleting until we have clarity on the events https://github.com/w3c/csswg-drafts/issues/7442
    {
      pattern: { type: /^scrollsnapchang(e|ing)$/ },
      matched: 2,
      delete: true
    }
  ],
  'fullscreen': [
    {
      pattern: { href: null },
      delete: true,
      matched: 4
    },
    {
      pattern: {  type: /^fullscreen(change|error)$/ },
      matched: 2,
      change: { bubbles: true, interface: "Event"}
    }
  ],
  'gamepad': [
    {
      pattern: { type: /^gamepad(dis)?connected$/ },
      matched: 2,
      change: { targets: ["Window"] }
    }
  ],
  'html': [
    // Pending resolution of https://github.com/whatwg/html/issues/682
    {
      pattern: { type: "input" },
      matched: 1,
      change: { interface: "InputEvent"}
    },
    // Matches "click" and "input" that extend events defined elsewhere
    {
      pattern: { targets: "Elements" },
      matched: 2,
      change: { targets: ["Element"] }
    },
    // Spec uses "fire a DND event" for these events:
    // https://html.spec.whatwg.org/multipage/dnd.html#fire-a-dnd-event
    {
      pattern: { href: /dnd.html#event-dnd/ },
      matched: 7,
      change: { interface: 'DragEvent', bubbles: true }
    },
    // The "HTMLElement" base interface receives most HTML events in theory,
    // but some of the events only fire on specific HTML elements in practice.
    // The following updates refine the target interfaces of these events.
    // (This is not a temporary fix: "HTMLElement" is the correct target
    // interface from a spec perspective, that's where the event handlers are
    // defined)
    // Also, the "cancel" event bubbles but is not cancelable on input elements
    // while it is (potentially) cancelable but does not bubble on other target
    // interfaces, so we need to duplicate the entry in the extract.
    {
      pattern: { type: "cancel"},
      matched: 1,
      change: {
        bubbles: true,
        cancelable: false,
        targets: ["HTMLInputElement"]
      }
    },
    {
      add: {
        type: "cancel",
        interface: "Event",
        bubbles: false,
        cancelable: true,
        targets: ["CloseWatcher", "HTMLDialogElement"],
        href: "https://html.spec.whatwg.org/multipage/indices.html#event-cancel",
        src: {
          format: "summary table",
          href: "https://html.spec.whatwg.org/multipage/indices.html#event-cancel"
        }
      }
    },
    {
      pattern: { type: "close"},
      matched: 1,
      change: { targets: ["CloseWatcher", "HTMLDialogElement", "MessagePort"] }
    },
    {
      pattern: { type: "change", targets: "HTMLElement"},
      matched: 1,
      change: { targets: ["HTMLInputElement", "HTMLSelectElement" ]}
    },
    {
      pattern: { type: /^context(lost|restored)$/},
      matched: 2,
      change: { targets: ["HTMLCanvasElement", "OffscreenCanvas" ]}
    },
    {
      pattern: { type: /^(formdata|reset|submit)$/},
      matched: 3,
      change: { targets: ["HTMLFormElement" ] }
    },
    {
      pattern: { type: "invalid"},
      matched: 1,
      // Submittable elements https://html.spec.whatwg.org/multipage/forms.html#category-submit
      // per https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#statically-validate-the-constraints
      change: { targets: ["HTMLButtonElement", "HTMLInputElement", "HTMLSelectElement", "HTMLTextAreaElement" ] }
    },
    {
      pattern: { type: "pointercancel"},
      matched: 1,
      change: {
        // Extraction code finds events index but fails to detect that the event
        // bubbles (bubbling is implicit because spec uses "fire a pointer event")
        bubbles: true,
        // Extraction code needs help to parse "Elements and Text nodes"
        targets: ["GlobalEventHandlers", "Text"]
      }
    },
    {
      pattern: { type: "select"},
      matched: 1,
      change: { targets: ["HTMLInputElement", "HTMLTextAreaElement" ]}
    },
    {
      pattern: { type: "toggle"},
      matched: 1,
      change: { targets: ["HTMLDetailsElement" ]}
    },
    {
      pattern: { targets: /^(HTMLMediaElement|HTMLSourceElement|TextTrack,HTMLTrackElement|HTMLTrackElement)/ },
      matched: 27,
      change: { bubbles: false}
    }
  ],
  // Crawler fails to parse dispatch syntax for "installresult".
  // Also, the spec reuses validationstatuschange from Geolocation Element but
  // went from duplication to a complete separate definition (instead of reuse)
  // for some reason. The interface, bubbling and cancelable properties need to
  // be completed as a result.
  'install-element': [
    {
      pattern: { type: "installresult" },
      matched: 1,
      change: {
        interface: "InstallResultEvent",
        bubbles: true
      }
    },
    {
      pattern: { type: "validationstatuschange" },
      matched: 1,
      change: {
        interface: "Event",
        bubbles: true,
        cancelable: true
      }
    }
  ],
  // Pending https://github.com/w3c/mediacapture-extensions/issues/176
  // but spec also uses a proxy "queue an event" algorithm that cannot be detected
  'mediacapture-extensions': [
    {
      pattern: { type: /^(cancel|error)$/ },
      matched: 6,
      change: { interface: "DOMException" }
    },
    {
      pattern: { type: /^(stream|track)$/ },
      matched: 3,
      change: { interface: "Event" }
    }
  ],
  'mediacapture-surface-control': [
    // Element fires at the "topmost event target", which extraction code
    // cannot map to the right interface.
    {
      pattern: { type: 'wheel' },
      matched: 1,
      change: { targets: ["HTMLElement"] }
    }
  ],
  'notifications': [
    {
      pattern: { type: /^notification(click|close)$/ },
      matched: 2,
      change: { interface: "NotificationEvent" }
    }
  ],
  'orientation-event': [
    // Spec uses an indirect "fire an orientation event" algo to fire events:
    // https://w3c.github.io/deviceorientation/#fire-an-orientation-event
    {
      pattern: { type: /^deviceorientation/ },
      matched: 2,
      change: { interface: 'DeviceOrientationEvent' }
    }
  ],
  'payment-request': [
    // Spec uses an indirect algo to fire events:
    // https://www.w3.org/TR/payment-request/#dfn-paymentrequest-updated-algorithm
    // That said, extraction could perhaps process the informative events
    // summary table to extract the interface name at some point:
    // https://www.w3.org/TR/payment-request/#summary
    {
      pattern: { type: /^(shipping|payer).*change$/ },
      matched: 3,
      change: { interface: "PaymentRequestUpdateEvent" }
    }
  ],
  // TODO: to-be-idenfied bug in reffy, see https://github.com/w3c/webref/commit/348b90a37475563d924f4da8156c290ca27d77e2#diff-3877beb696dd5561959ba0c9b8c1485e9c78fbed53b1ec6723ae68621940e0c7
  'periodic-background-sync': [
    {
      pattern: { type: "periodicsync" },
      matched: 1,
      change: { interface: "PeriodicSyncEvent" }
    }
  ],
  // Custom dispatch algorithms are not identified by crawler, and not
  // correctly written for now:
  // https://github.com/WICG/PEPC/issues/83
  'geolocation-element': [
    {
      pattern: { type: /^validationstatuschange|prompt(action|dismiss)$/ },
      matched: 3,
      change: {
        interface: "Event",
        bubbles: true,
        cancelable: true
      }
    },
    {
      pattern: { type: "location" },
      matched: 1,
      change: {
        interface: "Event"
      }
    }
  ],
  // Spec correctly fires the event at the <model> element, but the extraction
  // code fails to detect the underlying interface (and "error" is a generic
  // event)
  'model-element': [
    {
      pattern: { type: 'error' },
      matched: 1,
      change: { targets: ['HTMLModelElement'] }
    }
  ],
  // Spec uses specific formatting for the definition of the events and code
  // fails to idenfity GlobalEventHandlers as the target because the event
  // handler IDL attributes are defined in a different spec, and pointerevents
  // uses "topmost event target". Note: the extraction logic could perhaps be
  // improved to address this more directly.
  'pointerevents4': [
    {
      pattern: { type: /^(.*click|contextmenu|mouse.*|wheel)$/ },
      matched: 12,
      change: { targets: ["GlobalEventHandlers"] }
    }
  ],
  'pointerlock-2': [
    {
      pattern: { type: /^pointerlock(change|error)$/ },
      matched: 2,
      change: { bubbles: false, interface: "Event" }
    }
  ],
  'presentation-api': [
    {
      pattern: { type: "message" },
      matched: 1,
      change: {
        interface: "MessageEvent",
        href: "https://html.spec.whatwg.org/multipage/indices.html#event-message",
        isExtension: true
      }
    }
  ],
  // No event processing in the Prompt API for now
  'prompt-api': [
    {
      pattern: { type: /overflow$/ },
      matched: 2,
      change: { interface: "Event" }
    }
  ],
  'savedata': [
    {
      pattern: { type: "change" },
      matched: 1,
      change: {
        href: "https://wicg.github.io/netinfo/#handling-changes-to-the-underlying-connection",
        isExtension: true
      }
    }
  ],
  // The spec asks user agents *not* to fire the event:
  // https://w3c.github.io/mediacapture-screen-share/#ref-for-dfn-devicechange-1
  'screen-capture': [
    {
      pattern: { type: "devicechange" },
      matched: 1,
      delete: true
    }
  ],
  'speech-api': [
    {
      pattern: {
        type: /^(audiostart|soundstart|speechstart|speechend|soundend|audioend|start|end)$/,
        targets: "SpeechRecognition" },
      matched: 8,
      change: { interface: 'Event' }
    },
    {
      pattern: { type: /^(result|nomatch)$/ },
      matched: 2,
      change: { interface: 'SpeechRecognitionEvent' }
    },
    {
      pattern: { type: "error", targets: "SpeechRecognition" },
      matched: 1,
      change: { interface: "SpeechRecognitionErrorEvent" }
    },
    {
      pattern: { type: "voiceschanged" },
      matched: 1,
      change: { interface: 'Event' }
    },
    {
      pattern: {
        type: /^(start|end|pause|resume|mark|boundary)$/,
        targets: "SpeechSynthesisUtterance"
      },
      matched: 6,
      change: { interface: "SpeechSynthesisEvent" }
    },
    {
      pattern: { type: "error", targets: "SpeechSynthesisUtterance" },
      matched: 1,
      change: { interface: "SpeechSynthesisErrorEvent" }
    }

  ],
  'svg-animations': [
    {
      pattern: { type: /.*/ },
      matched: 3,
      change: {
        interface: "TimeEvent",
        targets: ["SVGAnimationElement"],
        bubbles: false
      }
    }
  ],
  'uievents': [
    // per https://github.com/w3c/uievents/issues/186
    { pattern: { type: /^(load|unload|abort|error|select)$/ },
      matched: 5,
      change: { interface: "Event" }
    }
  ],
  'xhr': [
    {
      pattern: { targets: 'XMLHttpRequestEventTarget' },
      matched: 7,
      change: { targets: ['XMLHttpRequest', 'XMLHttpRequestUpload'] }
    }
  ],
  'bluetooth': [
    {
      pattern: { type: /^(advertisementreceived|gattserverdisconnected)$/ },
      matched: 2,
      change: { targets: ['BluetoothDevice'], bubbles: true }
    }
  ],
  'webaudio-1.1': [
    {
      pattern: { type: 'ended' },
      matched: 1,
      change: { interface: 'Event' }
    },
    {
      pattern: { type: 'audioprocess' },
      matched: 1,
      change: { interface: 'AudioProcessingEvent' }
    }
  ],
  'webcodecs': [
    {
      pattern: { type: "dequeue" },
      matched: 4,
      change: { interface: 'Event' }
    }
  ],
  // see also https://github.com/KhronosGroup/WebGL/issues/3349
  'webgl1': [
    {
      add: {
        interface: "WebGLContextEvent",
        bubbles: false,
        type: "webglcontextlost",
        targets: ["HTMLCanvasElement", "OffscreenCanvas"] ,
        src: { "href": "https://registry.khronos.org/webgl/specs/latest/1.0/#CONTEXT_LOST" }
      }
    },
    {
      add: {
        interface: "WebGLContextEvent",
        bubbles: false,
        type: "webglcontextrestored",
        targets: ["HTMLCanvasElement", "OffscreenCanvas"] ,
        src: { "href": "https://registry.khronos.org/webgl/specs/latest/1.0/#CONTEXT_RESTORED" }
      }
    },
    {
      add: {
        interface: "WebGLContextEvent",
        bubbles: false,
        type: "webglcontextcreationerror",
        targets: ["HTMLCanvasElement", "OffscreenCanvas"] ,
        src: { "href": "https://registry.khronos.org/webgl/specs/latest/1.0/#CONTEXT_CREATION_ERROR" }
      }
    }
  ],
  // Spec fires two events at once on two different targets. The extraction
  // code does not understand that phrasing.
  'webmidi': [
    {
      pattern: { targets: null, type: "statechange" },
      matched: 1,
      delete: true
    },
    {
      pattern: { type: "statechange"},
      matched: 1,
      change: {
        targets: ["MIDIPort", "MIDIAccess" ]
      }
    }
  ],
  'web-animations-1': [
    {
      pattern: { type: /^(finish|cancel|remove)$/ },
      matched: 3,
      change: { interface: "AnimationPlaybackEvent"}
    }
  ],
  'window-controls-overlay': [
    // Pending https://github.com/WICG/window-controls-overlay/pull/60
    {
      pattern: { type: "geometrychange" },
      matched: 1,
      delete: true
    },
    {
      pattern: { type: "ongeometrychange" },
      matched: 1,
      change: {
        type: "geometrychange",
        targets: ["WindowControlsOverlay"],
        interface: 'WindowControlsOverlayGeometryChangeEvent'
      }
    }
  ]
};


function applyEventPatches(spec) {
  let errors = [];
  console.log(`Applying events patches for ${spec.shortname}`);
  for (const patch of patches[spec.shortname]) {
    let matched = 0;
    const updatedEvents = [];
    if (patch.add) {
      spec.events.push(patch.add);
      continue;
    }
    for (let event of spec.events) {
      const matches = Object.keys(patch.pattern).every(prop => {
        if (patch.pattern[prop] === null) {
          return event[prop] === null || event[prop] === undefined;
        } else if (typeof patch.pattern[prop] === "string") {
          return event[prop]?.toString() === patch.pattern[prop];
        }
        // Assume RegExp
        return event[prop]?.toString()?.match(patch.pattern[prop]);
      });
      if (matches) {
        matched++;
        if (patch.delete) {
          continue;
        } else if (patch.change) {
          for (const target of Object.keys(patch.change)) {
            if (patch.change[target] !== null) {
              event[target] = patch.change[target];
            }
            else {
              delete event[target];
            }
          }
        }
      }
      updatedEvents.push(event);
    }
    if (matched !== patch.matched) {
      errors.push(`The following patch for the ${spec.shortname} spec changes ${matched} events, but ${patch.matched} was expected: ${JSON.stringify(patch, null, 2)}`);
      continue;
    }
    spec.events = updatedEvents;
  }
  if (!errors.length) {
    spec.needsSaving = true;
  }
  return errors;
}

async function curateEvents(folder) {
  const rawIndex = await loadJSON(path.join(folder, 'index.json'));
  const index = JSON.parse(JSON.stringify(rawIndex));
  await expandCrawlResult(index, folder, ['events']);

  async function saveEvents(spec) {
    const pathname = path.join(folder, 'events', spec.shortname + '.json');
    if (spec.events.length) {
      const events = {
        spec: {
          title: spec.title,
          url: spec.crawled
        },
        events: spec.events
      };
      const json = JSON.stringify(events, null, 2) + '\n';
      await fs.writeFile(pathname, json);
    } else {
      await fs.unlink(pathname);
    }
  };

  let errors = [];
  for (const specShortname of Object.keys(patches)) {
    const spec = index.results.find(s => s.shortname === specShortname);
    if (!spec) {
      errors.push(`Could not find spec with shortname ${specShortname} for event patching`);
      continue;
    }
    if (!spec.events) {
      spec.events = [];
    }
    errors = errors.concat(applyEventPatches(spec));
  }

  for (const spec of index.results) {
    if (spec.needsSaving) {
      await saveEvents(spec);
      delete spec.needsSaving;
    }
  }

  // Update index file to add link to newly created events files
  // (and to delete link to deleted files although note prepare-curated.js
  // would automatically take care of that in any case)
  rawIndex.results.forEach(s => {
    if (s.events && index.results.find(ss => ss.url === s.url).events.length === 0) {
      delete s.events;
    }
    else if (!s.events && index.results.find(ss => ss.url === s.url).events?.length > 0) {
      s.events = `events/${s.shortname}.json`;
    }
  });
  const json = JSON.stringify(rawIndex, null, 2) + '\n';
  const pathname = path.join(folder, 'index.json');
  await fs.writeFile(pathname, json);

  if (errors.length) {
    throw new Error("\n- " + errors.join("\n- "));
  }
}


/**************************************************
Export methods for use as module
**************************************************/
export { curateEvents };

/**************************************************
Code run if the code is run as a stand-alone module
**************************************************/
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2] ?? 'curated';

  curateEvents(folder).catch(e => {
    console.error(e);
    process.exit(1);
  });
}
