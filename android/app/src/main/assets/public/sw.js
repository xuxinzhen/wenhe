/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "825e994b32a1b101bd750b1d886cff5f"
  }, {
    "url": "pwa-512x512.png",
    "revision": "0a1f33149644a19f8b839da8325505ce"
  }, {
    "url": "pwa-192x192.png",
    "revision": "71c9fea7d117c736dafaaf0daa4a403e"
  }, {
    "url": "index.html",
    "revision": "57033ffc3515496bcf37bf378e61dce5"
  }, {
    "url": "icon.svg",
    "revision": "c140aedf7162a96d8408c2572f7270ac"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "f2a2dd6a907ed2a5c1d8b84f5c42ac24"
  }, {
    "url": "src/assets/images/studio_tumbling_roll.jpg",
    "revision": "20ecbd33622857e9149ab87ed37518cb"
  }, {
    "url": "src/assets/images/studio_tumbling_peak.jpg",
    "revision": "74aaef66fe9cc9840fefdbc261626b23"
  }, {
    "url": "src/assets/images/studio_pullover_p2.jpg",
    "revision": "6a6dbfde0cf0d09aa8fea353351322b6"
  }, {
    "url": "src/assets/images/studio_pullover_p1.jpg",
    "revision": "c10aaf0b3a1b3bf43d2b9de118948a53"
  }, {
    "url": "src/assets/images/studio_pbar_vault.jpg",
    "revision": "a683a6c1e0858be6885728f6d3430926"
  }, {
    "url": "src/assets/images/studio_pbar_swing_1797678803377.jpg",
    "revision": "6407d607d2e937e1ea0d7c0034298792"
  }, {
    "url": "src/assets/images/studio_pbar_swing_1797677747295.jpg",
    "revision": "e72203fd98fa4e80540d9ebd3c57a7b6"
  }, {
    "url": "src/assets/images/studio_pbar_lsit.jpg",
    "revision": "dd0512573229c2465f3238aae907c894"
  }, {
    "url": "src/assets/images/studio_mat_tumbling_1797678803785.jpg",
    "revision": "0be8cec5f2bfe89acb73f2ecd4e14e1e"
  }, {
    "url": "src/assets/images/studio_mat_tumbling_1797677747133.jpg",
    "revision": "41ab01266cff6b4f247d6c6afe16198f"
  }, {
    "url": "src/assets/images/studio_bar_pullover_1797678802344.jpg",
    "revision": "0371c1621beecb6017894bec43966c58"
  }, {
    "url": "src/assets/images/studio_bar_pullover_1797677746881.jpg",
    "revision": "84dc46dd801d8da974c4d47edb4a4aad"
  }, {
    "url": "src/assets/images/posture_wall_crunch_full.jpg",
    "revision": "ac853d3834fd5b3be0e30ccd659b804b"
  }, {
    "url": "src/assets/images/posture_wall_crunch_close.jpg",
    "revision": "f12e066347bbf59b8b00ee193be92c8f"
  }, {
    "url": "src/assets/images/posture_pushup_full.jpg",
    "revision": "bec27685388dac43db847f024519671d"
  }, {
    "url": "src/assets/images/posture_pushup_close.jpg",
    "revision": "7f49f7aab280ded71d48602a98322749"
  }, {
    "url": "src/assets/images/posture_pullup_side.jpg",
    "revision": "0702602e022bf48025bb1b8031ef3cb0"
  }, {
    "url": "src/assets/images/posture_pullup_dual_1797576386297.jpg",
    "revision": "17aa39ed84596d66e626c2bceef0d666"
  }, {
    "url": "src/assets/images/posture_pullup_back.jpg",
    "revision": "9553b9ac339694eb6fe9ace137e429a4"
  }, {
    "url": "src/assets/images/posture_leg_stretch_hip.jpg",
    "revision": "5571aa5d1ca6ad21db203f9f8e1fafbd"
  }, {
    "url": "src/assets/images/posture_leg_stretch_full.jpg",
    "revision": "daa8f9b71155bd245100c95d461496f8"
  }, {
    "url": "src/assets/images/posture_jump_legs.jpg",
    "revision": "827504a9702015f31bf6818fccd6d1e3"
  }, {
    "url": "src/assets/images/posture_jump_full.jpg",
    "revision": "e439ec51b0d4dc4f9bc42676665f32ba"
  }, {
    "url": "src/assets/images/posture_dips_side.jpg",
    "revision": "a1e079a227a9b1cd4d0ff62633d6fe41"
  }, {
    "url": "src/assets/images/posture_dips_front.jpg",
    "revision": "a1f45887a2e53d142fddbc45c2d5ea34"
  }, {
    "url": "src/assets/images/posture_dips_dual_1797576389043.jpg",
    "revision": "6ecf7811df12c232c38e34ad7cf8e11b"
  }, {
    "url": "src/assets/images/posture_calf_full.jpg",
    "revision": "44b1275dd8f9ecbc264e7e035500fdd3"
  }, {
    "url": "src/assets/images/posture_calf_ankles.jpg",
    "revision": "d4c5151087d076d635425bc99730314e"
  }, {
    "url": "src/assets/images/posture_bwsquat_side.jpg",
    "revision": "b660d22c347c4edd0bb8ded6f9c543d8"
  }, {
    "url": "src/assets/images/posture_bwsquat_lower.jpg",
    "revision": "8dc4c946b4eaf17fe67fa3ff37bf4077"
  }, {
    "url": "src/assets/images/posture_barbell_squat_dual_1797576389173.jpg",
    "revision": "c095d7824a1d2402995700460691f1c8"
  }, {
    "url": "src/assets/images/posture_barbell_side.jpg",
    "revision": "7f68fd2ec2aeaa99895c3845b57b83d9"
  }, {
    "url": "src/assets/images/posture_barbell_front.jpg",
    "revision": "ec96b9693457e5e4743553fc29dbcb96"
  }, {
    "url": "src/assets/images/plank_side_variation_1797217054015.jpg",
    "revision": "b08acc9d97725c23c453026878e980c6"
  }, {
    "url": "src/assets/images/plank_mistake_sagging_1797217050985.jpg",
    "revision": "a020297b27e88080296d5e36b2986df5"
  }, {
    "url": "src/assets/images/plank_mistake_piked_1797217054825.jpg",
    "revision": "d5a67e3954b5a03d909dd59be85702bd"
  }, {
    "url": "src/assets/images/plank_correct_form_1797217050554.jpg",
    "revision": "35dd6877cbd0bcdb71cf52deb34e1d29"
  }, {
    "url": "src/assets/images/park_tumbling_peak.jpg",
    "revision": "745ee2f7973319aac53ec470b8785081"
  }, {
    "url": "src/assets/images/park_tumbling_land.jpg",
    "revision": "14f4cf3e1b2ea8fa6655fe6750003f09"
  }, {
    "url": "src/assets/images/park_pullup_real.jpg",
    "revision": "eefee30007e8e73e2be37dc40ae3221f"
  }, {
    "url": "src/assets/images/park_pullover_top.jpg",
    "revision": "3fc828858fe27e3ad98c8ea1b5210cef"
  }, {
    "url": "src/assets/images/park_pullover_kick.jpg",
    "revision": "5fc920ff5c42ef1c9de19039b63ca6fc"
  }, {
    "url": "src/assets/images/park_pbar_vault.jpg",
    "revision": "efb94008d3b4135166d2903bfd808265"
  }, {
    "url": "src/assets/images/park_pbar_lsit.jpg",
    "revision": "73a8d20aae76bff0ad5a7e230bd713f0"
  }, {
    "url": "src/assets/images/park_barbell_stand.jpg",
    "revision": "0fa47fe2369188acb3392c7e6eef0694"
  }, {
    "url": "src/assets/images/park_barbell_lowstart.jpg",
    "revision": "61bd23a0baf6df9e66d2009003f79f7d"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/studio_tumbling_peak-t8gnW-Pn.jpg",
    "revision": null
  }, {
    "url": "assets/studio_pullover_p1-DrlOWRfv.jpg",
    "revision": null
  }, {
    "url": "assets/studio_pbar_lsit-BDNJHAzU.jpg",
    "revision": null
  }, {
    "url": "assets/posture_wall_crunch_full-CwVgAF7w.jpg",
    "revision": null
  }, {
    "url": "assets/posture_pushup_full-BfHP4ome.jpg",
    "revision": null
  }, {
    "url": "assets/posture_pullup_side-BTmDowun.jpg",
    "revision": null
  }, {
    "url": "assets/posture_leg_stretch_full-6NUDvybw.jpg",
    "revision": null
  }, {
    "url": "assets/posture_jump_full-DqQxuBG6.jpg",
    "revision": null
  }, {
    "url": "assets/posture_dips_side-BodUKdro.jpg",
    "revision": null
  }, {
    "url": "assets/posture_calf_full-9ARAZP8L.jpg",
    "revision": null
  }, {
    "url": "assets/posture_bwsquat_side-BLoaLDcw.jpg",
    "revision": null
  }, {
    "url": "assets/posture_barbell_side-BtSEikX4.jpg",
    "revision": null
  }, {
    "url": "assets/posture_barbell_front-DaA8jSFs.jpg",
    "revision": null
  }, {
    "url": "assets/plank_side_variation_1797217054015-C-cRIo_F.jpg",
    "revision": null
  }, {
    "url": "assets/plank_mistake_sagging_1797217050985-BRC63hfn.jpg",
    "revision": null
  }, {
    "url": "assets/plank_mistake_piked_1797217054825-Qc2_R0TG.jpg",
    "revision": null
  }, {
    "url": "assets/plank_correct_form_1797217050554-Cuimn2Lx.jpg",
    "revision": null
  }, {
    "url": "assets/index-CuD--fiJ.css",
    "revision": null
  }, {
    "url": "assets/index-BbGT3cwx.js",
    "revision": null
  }, {
    "url": "assets/aistudio/670442fd2527156f80a3c524ac1152fa_0a2ab2af.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/595a4490ac63c26309508c89eca73780_db5dff75.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/4c9242c664e40a6945a578c0d84142fe_7da9f7ba.jpg",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "f2a2dd6a907ed2a5c1d8b84f5c42ac24"
  }, {
    "url": "icon.svg",
    "revision": "c140aedf7162a96d8408c2572f7270ac"
  }, {
    "url": "pwa-192x192.png",
    "revision": "71c9fea7d117c736dafaaf0daa4a403e"
  }, {
    "url": "pwa-512x512.png",
    "revision": "0a1f33149644a19f8b839da8325505ce"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "825e994b32a1b101bd750b1d886cff5f"
  }, {
    "url": "manifest.webmanifest",
    "revision": "a3e79eee2f23a15ea9e84a73eba7cf35"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/\/src\/assets\/images\/.*\.(?:jpg|jpeg|png|webp)$/i, new workbox.CacheFirst({
    "cacheName": "plank-form-images-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 20,
      maxAgeSeconds: 7776000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/\/voices\/.*\.(?:mp3|json)$/i, new workbox.CacheFirst({
    "cacheName": "wenhe-voice-packs-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 120,
      maxAgeSeconds: 15552000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
