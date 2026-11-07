# Changelog (v0.5.8)

## Added
- **PDF Markdown Support (local):** Added ability to link local PDF in Markdown. See example: 

  `![PDF Name](file:///C:/Users/Name/Documents/file.pdf)`

  `![PDF Name](/home/name/Documents/file.pdf)`

## Fixed (Further Updated in 0.5.9)
- **Max Tokenization:** Tokenization now dynamically processes the full length of transcripts instead of using a fixed character cap.

# Changelog (v0.5.7)

## Improved
- **Performance and Stability:**
  - Resolved an infinite re-render loop in YouTube Search that caused high CPU utilization and application crashes (React Error #185) after performing ad-hoc keyword searches.
  - Decoupled search bar state synchronization so background prop updates no longer re-trigger active filtering.
  - Optimized video list header layout measurements to eliminate redundant layout reflows during view transitions.

# Changelog (v0.5.6)

## Improved
- **Notes View:** 
  - Added formatting toolbar for accessibility.
  - Added WYSIWIG Mode so user can edit while simultaneously seeing live preview. Markdown Mode remains available as an option.

- **Logs Entry Template:**
  - Added shorthand to custom event mapping to account for **multiple** events. See example:
  
    `{{@event: --12-25 = "Christmas", --12-26 = "Boxing Day", --01-01 = "New Year"}}`

- **Other Minor Changes:**
  - New databases only: auto_vacuum chosen before the first table exists.
  - Markdown change: support local paths for images. See example:

    `![Image](file:///C:/Users/Name/Pictures/Image.png)`

    `![Image](/home/name/Pictures/Image.png)`

# Changelog (v0.5.5)

## Added
- **Notifications:** Added a notification modal upon entering a workspace to bring pending action items to the user's attention, rather than relying solely on the easily overlooked pin indicator in the titlebar.

## Improved
- **Notes filtering:** Added a **No Drives** option to the Notes panel's Drive filter to show notes that haven't been assigned to a Drive.
- **Markdown insertion spacing:** Improved context-menu insertions in the Notes Markdown editor to add appropriate blank-line spacing when inserting formatting into empty lines between existing text blocks.
- **Cite Moment:** Added option to toggle between citing timestamped video in the video player as a Thought or as a Quote. (Previously, citing moments only represented blockquotes as Thoughts).
- **Full-text search:** Improved database-backed full-text search (FTS) to enhance search functionality.
- **Themes:** Added Content Theme tab, so user can separate theme for reading content from the rest of the workspace theme.
- **Q&A Format:** Uses blockquote format to construct Q&A (three ways) to address previous limitations of Q&A (previously single-line only):

```
First:
> [!QA] Single-line Question?
> Single-line Answer

Second (note: equivalent to previous, but for readability):
> [!QA]
> Single-line Question?
> Single-line Answer

Third (note: `---` separates question from answer):
> [!QA]
> Multi-line
>
> Question?
> ---
> Multi-line
>
> Answer
```