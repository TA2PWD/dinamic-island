# Tasks

Open work, grouped by area, in the order it is planned: first the language support is built, then the tabs.
The speed work on the foundation is done; see [performance.md](performance.md). A finished item is removed from here and recorded in
[progress.md](progress.md).

## 1. Language support

The interface is Turkish now and will support more languages later. The infrastructure is built now, so
that a new language needs only its texts. It is a small module of our own
([decision 027](decisions.md#027-a-small-language-module-of-our-own)).

- [ ] Design the 12-hour clock in Figma: the closed island and the home page's large clock have only 24 hours there.
- [ ] A change of language takes effect without starting the app again.
- [ ] A check that no interface text is written in a component.
- [ ] Check the closed island, the capsule and the tab tooltip with the longest text of each language against Figma.
- [ ] Keep [language.md](../systems/language.md) true as the rest is built, and take a new decision in place of [decision 015](decisions.md#015-english-for-code-and-documents-turkish-for-the-interface) if the rule for the interface changes.

## 2. Tabs

- [ ] Start the tabs once the language support is done. Each tab is planned with the user first; its document in [`docs/tabs/`](../tabs/) is the plan.

## Later

- [ ] The user documents in [`docs/user/`](../user/): written when the app is finished or close to it.
