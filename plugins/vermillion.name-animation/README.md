# Name animation

Choose a style in plugin settings, then run `/nameanimation text:<name>` in the destination channel. The GIF is generated locally and sent directly, without a preview or confirmation. Sending needs a network connection. Stopping during an upload requests cancellation, but cannot guarantee Discord did not receive it. Requires `vermillion.command-lib (version 1.x)`.

This is experimental: generation performance and upload are not yet verified on a phone. Rendering runs synchronously and could pause the interface. If a command fails, check Diagnostics in plugin settings before restarting. The session-only log excludes text, channel IDs, tokens, paths, and raw errors. Supported styles are Gold, Chrome, and Ember; unsupported characters are rejected. Arabic shaping is approximate and mixed-direction text may not display correctly.
