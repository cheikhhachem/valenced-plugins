# Name animation

Choose a style in plugin settings, then run `/nameanimation text:<name>` in the destination channel. The GIF is generated locally. A preview appears before the explicit Send button; cancel or dismiss the preview to avoid uploading. Sending needs a network connection. Stopping during an upload requests cancellation, but cannot guarantee Discord did not receive it. Requires `vermillion.command-lib (version 1.x)`.

This is experimental: GIF preview, generation performance, and upload are not yet verified on a phone. Rendering runs synchronously and could pause the interface. Preview loading failure disables sending. Supported styles are Gold, Chrome, and Ember; unsupported characters are rejected. Arabic shaping is approximate and mixed-direction text may not display correctly.
