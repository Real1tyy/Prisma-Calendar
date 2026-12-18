### Improved

- **Prisma waits for LiveSync to catch up**: on a device that was closed or asleep, Prisma no longer marks events done, generates recurring instances or trashes duplicates from outdated notes. With Self-hosted LiveSync installed, these automatic writes wait until LiveSync has fetched everything pending, so they no longer turn into conflicts with what you did on another device. Your own edits never wait. See [Multiple devices and sync](./features/advanced/multi-device-sync.md#waiting-for-livesync).
