# Changelog (v0.5.9)

## Added
- **Context Menu Update:** Added ability to select local file, with flyout options for PDF and image.
- **Alias:** Added alias for Workbooks.

## Fixed
- **Local file paths:** Supports common file name characters like spaces, underscores, and hyphens.

## Updated
- **Max Tokenization:** Tokenization now dynamically processes the full length of transcripts instead of using a fixed character cap.
- **Other Impovements:**
  - Display 3 earlier days before Today in Logs, instead of showing Today's entry in absolute center.
  - Truncate "Sequence (Create Sequence) text on text-overflow in the Sidebar.

# Changelog (v0.5.8)

## Added
- **PDF Markdown Support (local):** Added ability to link local PDF in Markdown. See example: 

  `![PDF Name](file:///C:/Users/Name/Documents/file.pdf)`

  `![PDF Name](/home/name/Documents/file.pdf)`

## Fixed
- **Max Tokenization:** Increased max tokenization of transcripts from 50,000 characters to 300,000 characters.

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