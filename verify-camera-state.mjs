import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const script = readFileSync(new URL('./public/app.js', import.meta.url), 'utf8');
const photo = 'data:image/jpeg;base64,UPLOAD';

function app(seed = {}) {
  const storage = new Map([['lensup-v1', JSON.stringify({ version: 'improved', onboardingComplete: true, accountComplete: true, route: 'home', ...seed })]]);
  const root = { innerHTML: '' };
  const document = {
    baseURI: 'http://localhost:3181/', body: { className: '' }, activeElement: null,
    querySelector: selector => selector === '#app' ? root : null,
    querySelectorAll: () => [], addEventListener: () => {},
    createElement: tag => tag === 'canvas' ? {
      width: 0, height: 0,
      getContext: () => ({ fillRect() {}, drawImage() {}, set fillStyle(_) {} }),
      toDataURL: () => photo
    } : { files: [{}], click() { this.onchange?.() } }
  };
  class FileReader { readAsDataURL() { this.result = photo; this.onload?.() } }
  class Image { naturalWidth = 400; naturalHeight = 300; set src(_) { this.onload?.() } }
  const context = vm.createContext({
    document, FileReader, Image, URL, URLSearchParams,
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    location: { search: '' }, window: { history: { replaceState() {} }, scrollTo() {}, addEventListener() {}, innerHeight: 900, innerWidth: 1300 },
    crypto: { randomUUID: () => 'test-id' }, setTimeout() {}, console
  });
  vm.runInContext(script + '\n;globalThis.testApp={state,action,capturePreviewSource,capturePreviewVariant,moduleCapture,communityPhoto,photo,rendered:()=>document.querySelector("#app").innerHTML};', context);
  return { ...context.testApp, saved: () => JSON.parse(storage.get('lensup-v1')) };
}

// Branch attempts keep the selected source through preview, capture, and reloadable state.
for (const source of ['http://localhost:3181/assets/landscape.jpg', photo]) {
  const a = app({ route: 'ideas', source, activePracticeId: 'practice-1', practiceCounter: 1, practiceSessions: [{ id: 'practice-1', number: 1, status: 'in-progress', snapshot: { source, attempts: [] } }] });
  a.state.idea = 1;
  a.action('try');
  assert.equal(a.capturePreviewSource(), source);
  a.state.cameraZoom = 35;
  a.action('shutter');
  a.action('confirm-capture');
  assert.equal(a.state.attempts[0].src, source);
  assert.equal(a.state.attempts[0].zoomLevel, 35);
  assert.equal(a.state.route, 'compare');
  assert.equal(a.saved().attempts[0].src, source);
}

const galleryBranch = app({ route: 'ideas', source: 'http://localhost:3181/assets/landscape.jpg' });
galleryBranch.action('try');
galleryBranch.action('upload-attempt');
await Promise.resolve();
await Promise.resolve();
assert.equal(galleryBranch.state.modal, 'capture');
galleryBranch.action('confirm-capture');
assert.equal(galleryBranch.state.attempts[0].src, photo);
galleryBranch.action('feedback-photo:B');
assert.equal(galleryBranch.state.postDraft.source, photo);

// Every module captures the source shown by its lesson and retains the result record.
for (const skill of ['Lighting', 'Composition', 'Framing', 'Depth']) {
  const a = app({ route: 'lesson', learnReady: true, moduleUpdateApplied: true, moduleSkill: skill, challenge: 1, collectionPhotos: [photo], moduleProgress: { Lighting: [], Composition: [], Framing: [], Depth: [] } });
  a.action('lesson-capture');
  assert.equal(a.capturePreviewSource(), photo);
  assert.match(a.rendered(), /camera-guidance-overlay/);
  a.action('shutter');
  a.action('confirm-capture');
  assert.equal(a.moduleCapture(skill, 1).src, photo);
  assert.equal(a.state.route, 'results');
  assert.equal(a.saved().moduleAttempts.at(-1).src, photo);
}

const galleryModule = app({ route: 'lesson', learnReady: true, moduleSkill: 'Depth', challenge: 1, moduleUpdateApplied: true, moduleProgress: { Lighting: [], Composition: [], Framing: [], Depth: [] } });
galleryModule.action('lesson-capture');
galleryModule.action('upload-attempt');
await Promise.resolve();
await Promise.resolve();
galleryModule.action('confirm-capture');
assert.equal(galleryModule.moduleCapture('Depth', 1).src, photo);
assert.equal(galleryModule.saved().moduleAttempts.at(-1).src, photo);

// Post camera gallery selection opens the post preview and preserves the upload.
const post = app({ route: 'post', postOrigin: 'direct', postDraft: { ready: false, source: null } });
post.action('post-camera');
post.action('upload-attempt');
await Promise.resolve();
await Promise.resolve();
assert.equal(post.state.modal, 'post-camera');
post.action('post-use-photo');
assert.equal(post.state.postDraft.source, photo);
assert.equal(post.state.route, 'post');

const directUpload = app({ route: 'post', postOrigin: 'direct', postDraft: { ready: false, source: null } });
directUpload.action('post-upload');
await Promise.resolve();
await Promise.resolve();
assert.equal(directUpload.state.postDraft.source, photo);
assert.equal(directUpload.saved().postDraft.source, photo);
directUpload.state.question = 'What would you change?';
directUpload.action('post');
assert.equal(directUpload.state.ownPosts[0].photos[0].src, photo);

const raw = app({ route: 'source', source: null });
raw.action('initial-camera');
assert.doesNotMatch(raw.rendered(), /camera-guidance-overlay/);
raw.action('upload-attempt');
await Promise.resolve();
await Promise.resolve();
raw.action('confirm-capture');
assert.equal(raw.state.source, photo);
assert.equal(raw.state.sourceVariant, 'original camera-tune-0-0');
assert.equal(raw.saved().source, photo);

// Starting-photo lighting and crop survive confirmation, attempts, and leaving for My Experiments.
const adjustedStart = app({ route: 'source', source: null, activePracticeId: 'practice-1', practiceCounter: 1, practiceSessions: [{ id: 'practice-1', number: 1, status: 'in-progress', resumeRoute: 'source', snapshot: { source: null, attempts: [] } }] });
adjustedStart.action('initial-camera');
adjustedStart.state.cameraAdjustment = 40;
adjustedStart.state.cameraZoom = 25;
adjustedStart.action('confirm-capture');
assert.match(adjustedStart.state.sourceVariant, /camera-tune-0-40/);
assert.match(adjustedStart.state.sourceVariant, /camera-zoom-25/);
assert.equal(adjustedStart.saved().sourceVariant, adjustedStart.state.sourceVariant);
adjustedStart.action('try');
adjustedStart.action('confirm-capture');
assert.match(adjustedStart.state.attempts[0].variant, /camera-tune-0-40/);
assert.match(adjustedStart.state.attempts[0].variant, /camera-zoom-25/);
assert.match(adjustedStart.rendered(), /filter:brightness\(1\.16\)/);
adjustedStart.action('experiments:home');
assert.equal(adjustedStart.saved().practiceSessions[0].snapshot.attempts[0].variant, adjustedStart.state.attempts[0].variant);
assert.equal(adjustedStart.saved().practiceSessions[0].resumeRoute, 'compare');

// Community follow ups keep their parent source, whether it is a sample or upload.
for (const source of ['http://localhost:3181/assets/lake-base.jpg', photo]) {
  const ownPost = { id: 'post-1', photos: [{ id: 'A', src: source, variant: 'original', adjustments: [] }], comments: { A: [] }, savedAdvice: [] };
  const a = app({ route: 'critique', ownPosts: [ownPost], activeCommunityPostId: 'post-1', communityAttempt: 0 });
  a.action('add-community-attempt');
  a.action('post-camera');
  assert.equal(a.capturePreviewSource(), source);
  assert.match(a.rendered(), /camera-guidance-overlay/);
  a.action('shutter');
  a.action('post-use-photo');
  assert.equal(a.state.postDraft.source, source);
  a.state.question = 'How is this?';
  a.action('post');
  assert.equal(a.communityPhoto('B').src, source);
}

const followupGallery = app({ route: 'post', postOrigin: 'followup', postDraft: { postId: 'post-1', parent: 'A', ready: false, source: null }, ownPosts: [{ id: 'post-1', photos: [{ id: 'A', src: photo, variant: 'original' }], comments: { A: [] } }] });
followupGallery.action('post-camera');
assert.match(followupGallery.rendered(), /camera-guidance-overlay/);
followupGallery.action('go:post');
assert.equal(followupGallery.state.postOrigin, 'followup');
assert.equal(followupGallery.state.route, 'post');
followupGallery.action('post-camera');
followupGallery.action('upload-attempt');
await Promise.resolve();
await Promise.resolve();
assert.equal(followupGallery.state.modal, 'post-camera');
followupGallery.action('post-use-photo');
assert.equal(followupGallery.state.postDraft.source, photo);

const advicePost = { id: 'post-1', photos: [{ id: 'A', src: photo, variant: 'original', adjustments: [] }], comments: { A: [] }, savedAdvice: [{ id: 'advice-1', photoId: 'A', comment: { id: 'comment-1', idea: 1, author: 'Alex', body: 'Move to the side.' } }] };
const advice = app({ route: 'critique', ownPosts: [advicePost], activeCommunityPostId: 'post-1' });
advice.action('try-saved-advice:advice-1');
assert.equal(advice.capturePreviewSource(), photo);
assert.match(advice.rendered(), /camera-guidance-overlay/);
advice.action('shutter');
advice.action('confirm-capture');
assert.equal(advice.state.postDraft.source, photo);

console.log('Camera state flows verified: branches, four modules, direct posts, and community follow ups.');
