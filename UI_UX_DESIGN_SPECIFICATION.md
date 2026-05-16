# Office Ledger - UI/UX Design Specification

## For Figma & Google Design Resources

**Document Version:** 1.0  
**Target Audience:** UI/UX Designers, Design Systems Team  
**Export Formats:** Figma, Adobe XD, Google Design Kits

---

## Table of Contents

1. [Design System Overview](#design-system-overview)
2. [Color System](#color-system)
3. [Typography System](#typography-system)
4. [Spacing & Layout](#spacing--layout)
5. [Component Library](#component-library)
6. [Page Templates](#page-templates)
7. [Navigation Design](#navigation-design)
8. [Icons & Imagery](#icons--imagery)
9. [Mobile & Responsive Design](#mobile--responsive-design)
10. [Dark Mode (Optional)](#dark-mode-optional)
11. [Animation Guidelines](#animation-guidelines)
12. [Accessibility Standards](#accessibility-standards)

---

## Design System Overview

### Design Principles

1. **Clarity**: Information should be immediately understandable
2. **Consistency**: Familiar patterns across all screens
3. **Efficiency**: Users accomplish tasks with minimal steps
4. **Trust**: Professional appearance builds confidence
5. **Accessibility**: Inclusive design for all users

### System Characteristics

- **Modern**: Clean, minimal aesthetic (2024+ design trends)
- **Professional**: Suitable for enterprise/corporate environment
- **Responsive**: Works on desktop, tablet, mobile
- **Accessible**: WCAG AAA compliant
- **Scalable**: Modular component system

---

## Color System

### Primary Color Palette

```
PRIMARY - Trust & Action
├─ Brand Blue (Primary)
│  ├─ 50:  #EFF6FF    (Lightest, backgrounds)
│  ├─ 100: #DBEAFE    (Very light)
│  ├─ 200: #BFDBFE    (Light hover)
│  ├─ 300: #93C5FD    (Light)
│  ├─ 400: #60A5FA    (Medium-light)
│  ├─ 500: #3B82F6    (Primary, main actions)
│  ├─ 600: #2563EB    (Primary, hover/focus)
│  ├─ 700: #1D4ED8    (Primary, active/pressed)
│  ├─ 800: #1E40AF    (Dark)
│  └─ 900: #1E3A8A    (Darkest)

SECONDARY - Creativity & Enhancement
├─ Purple
│  ├─ 50:  #F3E8FF
│  ├─ 500: #A855F7    (Secondary accent)
│  └─ 600: #9333EA    (Secondary hover)

SUCCESS - Positive, Approval, Complete
├─ Green
│  ├─ 50:  #ECFDF5
│  ├─ 500: #10B981    (Success state)
│  ├─ 600: #059669    (Success hover)
│  └─ 700: #047857    (Success active)

WARNING - Caution, Attention Needed
├─ Amber/Orange
│  ├─ 50:  #FFFBEB
│  ├─ 500: #F59E0B    (Warning state)
│  ├─ 600: #D97706    (Warning hover)
│  └─ 700: #B45309    (Warning active)

ERROR - Rejection, Danger
├─ Red
│  ├─ 50:  #FEF2F2
│  ├─ 500: #EF4444    (Error state)
│  ├─ 600: #DC2626    (Error hover)
│  └─ 700: #B91C1C    (Error active)

NEUTRAL - Text, Borders, Backgrounds
├─ Gray
│  ├─ 50:  #F9FAFB    (Lightest BG)
│  ├─ 100: #F3F4F6    (Light BG, hover)
│  ├─ 200: #E5E7EB    (Light border)
│  ├─ 300: #D1D5DB    (Border)
│  ├─ 400: #9CA3AF    (Secondary text)
│  ├─ 500: #6B7280    (Tertiary text)
│  ├─ 600: #4B5563    (Body text)
│  ├─ 700: #374151    (Strong text)
│  ├─ 800: #1F2937    (Dark text)
│  └─ 900: #111827    (Darkest text)
```

### Color Usage

| Element                        | Color                           | Hex     | Usage                           |
| ------------------------------ | ------------------------------- | ------- | ------------------------------- |
| **Buttons - Primary**          | Blue 600                        | #2563EB | Main CTAs, submit buttons       |
| **Buttons - Primary Hover**    | Blue 700                        | #1D4ED8 | Hover state                     |
| **Buttons - Primary Disabled** | Blue 300 + 60% opacity          | #93C5FD | Disabled state                  |
| **Buttons - Secondary**        | Gray 200 border + Gray 700 text |         | Alt actions                     |
| **Buttons - Danger**           | Red 600                         | #DC2626 | Delete, reject actions          |
| **Links**                      | Blue 600                        | #2563EB | Hyperlinks, navigation          |
| **Link Hover**                 | Blue 700                        | #1D4ED8 | Active link                     |
| **Status - Success**           | Green 600                       | #059669 | Approved, active, present       |
| **Status - Warning**           | Amber 500                       | #F59E0B | Late, pending, pending approval |
| **Status - Error**             | Red 600                         | #DC2626 | Rejected, absent, blocked       |
| **Status - Info**              | Blue 500                        | #3B82F6 | Remote, pending, information    |
| **Background - Primary**       | White                           | #FFFFFF | Page backgrounds                |
| **Background - Secondary**     | Gray 50                         | #F9FAFB | Card backgrounds, sections      |
| **Background - Hover**         | Gray 100                        | #F3F4F6 | Row hover, button hover         |
| **Text - Primary**             | Gray 900                        | #111827 | Main heading, body text         |
| **Text - Secondary**           | Gray 600                        | #4B5563 | Labels, metadata                |
| **Text - Tertiary**            | Gray 500                        | #6B7280 | Placeholder, disabled           |
| **Border - Light**             | Gray 200                        | #E5E7EB | Subtle dividers                 |
| **Border - Standard**          | Gray 300                        | #D1D5DB | Card borders, inputs            |
| **Border - Strong**            | Gray 400                        | #9CA3AF | Form focus, active              |

### Status Badge Colors

```
┌──────────────────────────────────────────┐
│ ATTENDANCE STATUS                        │
├──────────────────────────────────────────┤
│ Present     → Green 600 (#059669)        │
│ Late        → Orange 500 (#F59E0B)       │
│ Remote      → Blue 500 (#3B82F6)         │
│ On Leave    → Gray 500 (#6B7280)         │
│ Absent      → Red 600 (#DC2626)          │
│
│ MEMBERSHIP STATUS                        │
├──────────────────────────────────────────┤
│ Active      → Green 600 (#059669)        │
│ Pending     → Blue 500 (#3B82F6)         │
│ Rejected    → Red 600 (#DC2626)          │
│ Deactivated → Gray 500 (#6B7280)         │
│
│ REQUEST STATUS                           │
├──────────────────────────────────────────┤
│ Approved    → Green 600 (#059669)        │
│ Pending     → Blue 500 (#3B82F6)         │
│ Rejected    → Red 600 (#DC2626)          │
│
│ TASK PRIORITY                            │
├──────────────────────────────────────────┤
│ Low         → Gray 500 (#6B7280)         │
│ Medium      → Blue 500 (#3B82F6)         │
│ High        → Orange 500 (#F59E0B)       │
│ Urgent      → Red 600 (#DC2626)          │
│
│ TASK STATUS                              │
├──────────────────────────────────────────┤
│ Backlog     → Gray 500 (#6B7280)         │
│ To-do       → Blue 500 (#3B82F6)         │
│ In Progress → Purple 500 (#A855F7)       │
│ Done        → Green 600 (#059669)        │
│ Blocked     → Red 600 (#DC2626)          │
└──────────────────────────────────────────┘
```

---

## Typography System

### Font Family

```
Primary Font: Inter
Fallbacks: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif
Google Fonts URL: https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap
```

### Font Sizes & Line Heights

```
HEADINGS

H1 - Page Title
├─ Size: 32px
├─ Line Height: 40px (1.25)
├─ Weight: 700 (Bold)
├─ Letter Spacing: -0.5px
├─ Margin Bottom: 24px
└─ Example: Dashboard title, page header

H2 - Section Heading
├─ Size: 24px
├─ Line Height: 32px (1.33)
├─ Weight: 700 (Bold)
├─ Letter Spacing: -0.25px
├─ Margin Bottom: 16px
└─ Example: Section titles, card titles

H3 - Subsection Heading
├─ Size: 20px
├─ Line Height: 28px (1.4)
├─ Weight: 600 (Semibold)
├─ Letter Spacing: 0px
├─ Margin Bottom: 12px
└─ Example: Filter headers, sub-titles

H4 - Minor Heading
├─ Size: 16px
├─ Line Height: 24px (1.5)
├─ Weight: 600 (Semibold)
├─ Letter Spacing: 0px
├─ Margin Bottom: 8px
└─ Example: Form labels, card sub-titles

BODY TEXT

Body - Regular (Default)
├─ Size: 16px
├─ Line Height: 24px (1.5)
├─ Weight: 400 (Regular)
├─ Letter Spacing: 0px
└─ Example: Paragraph text, descriptions

Body - Small
├─ Size: 14px
├─ Line Height: 20px (1.43)
├─ Weight: 400 (Regular)
├─ Letter Spacing: 0px
└─ Example: Secondary text, metadata

Caption
├─ Size: 12px
├─ Line Height: 16px (1.33)
├─ Weight: 400 (Regular)
├─ Letter Spacing: 0px
└─ Example: Timestamps, minor labels

MONOSPACE (for code/IDs)
├─ Font: 'Courier New', monospace
├─ Size: 13px
├─ Line Height: 18px
├─ Example: Employee IDs, codes
```

### Font Weight Usage

```
400 - Regular (Body text, descriptions)
500 - Medium (Secondary headings, strong text)
600 - Semibold (Subheadings, labels, strong emphasis)
700 - Bold (Main headings, CTA text)
800 - Extra Bold (Page titles, important alerts)
```

### Text Styles (CSS Classes)

```scss
// Heading Styles
.heading-h1 {
  font-size: 32px;
  font-weight: 700;
  line-height: 40px;
}
.heading-h2 {
  font-size: 24px;
  font-weight: 700;
  line-height: 32px;
}
.heading-h3 {
  font-size: 20px;
  font-weight: 600;
  line-height: 28px;
}
.heading-h4 {
  font-size: 16px;
  font-weight: 600;
  line-height: 24px;
}

// Body Styles
.body-regular {
  font-size: 16px;
  font-weight: 400;
  line-height: 24px;
}
.body-small {
  font-size: 14px;
  font-weight: 400;
  line-height: 20px;
}
.body-xsmall {
  font-size: 12px;
  font-weight: 400;
  line-height: 16px;
}

// Text Modifiers
.text-muted {
  color: #6b7280;
}
.text-secondary {
  color: #4b5563;
}
.text-primary {
  color: #111827;
}
.text-error {
  color: #dc2626;
}
.text-success {
  color: #059669;
}
.text-warning {
  color: #f59e0b;
}
.text-info {
  color: #3b82f6;
}
```

---

## Spacing & Layout

### Spacing Scale

```
2px   (xs)   - Minimal gaps, tight spacing
4px   (sm)   - Small gaps between elements
8px   (md)   - Standard spacing (most common)
12px  (ml)   - Medium-large gaps
16px  (lg)   - Large spacing, card padding
24px  (xl)   - Extra large spacing, section spacing
32px  (2xl)  - Large gaps, major sections
48px  (3xl)  - Maximum spacing, page margins
64px  (4xl)  - Rare, used for major sections
```

### Layout Grid

```
Desktop (1440px width):
├─ Margin: 48px (left & right)
├─ Content width: 1344px
├─ Column grid: 12 columns
├─ Gutter: 24px
└─ Container max-width: 1280px

Tablet (768px width):
├─ Margin: 24px (left & right)
├─ Content width: 720px
├─ Column grid: 8 columns
├─ Gutter: 16px
└─ No fixed max-width

Mobile (375px width):
├─ Margin: 16px (left & right)
├─ Content width: 343px (100% - margins)
├─ Column grid: 4 columns
├─ Gutter: 12px
└─ Full width layout
```

### Common Spacing Patterns

```
Page Layout:
└─ Top margin: 32px
└─ Bottom margin: 32px
└─ Left/Right margin: 48px (desktop) / 24px (tablet) / 16px (mobile)

Card Layout:
└─ Padding: 24px (desktop) / 16px (mobile)
└─ Gap between cards: 16px
└─ Border radius: 8px
└─ Box shadow: 0 1px 2px rgba(0,0,0,0.05)

Form Groups:
└─ Margin bottom: 24px (between fields)
└─ Label margin bottom: 8px
└─ Helper text margin top: 6px

List Items:
└─ Vertical padding: 12px
└─ Horizontal padding: 16px
└─ Gap between items: 0 (no gap)
└─ Border bottom: 1px solid #E5E7EB (except last item)

Button Groups:
└─ Gap between buttons: 12px
└─ Vertical stacking gap (mobile): 12px
```

---

## Component Library

### Buttons

#### Primary Button

```
State: Default
├─ Background: #2563EB (Blue 600)
├─ Text: White (#FFFFFF)
├─ Padding: 10px 16px (compact) / 12px 24px (large)
├─ Font: 14px semibold
├─ Border radius: 6px
└─ Box shadow: None

State: Hover
├─ Background: #1D4ED8 (Blue 700)
└─ Cursor: pointer

State: Active/Pressed
├─ Background: #1E40AF (Blue 800)
└─ Transform: scale(0.98)

State: Focus
├─ Outline: 2px solid #2563EB
├─ Outline offset: 2px
└─ Background: #1D4ED8

State: Disabled
├─ Background: #93C5FD (Blue 300)
├─ Opacity: 60%
├─ Cursor: not-allowed
└─ Color: #6B7280

Size Variants:
├─ Small: 32px height, 8px 12px padding
├─ Default: 40px height, 10px 16px padding
└─ Large: 48px height, 12px 24px padding
```

#### Secondary Button

```
State: Default
├─ Background: Transparent
├─ Border: 1px solid #D1D5DB (Gray 300)
├─ Text: #374151 (Gray 700)
├─ Padding: 10px 16px
├─ Font: 14px semibold
├─ Border radius: 6px
└─ Box shadow: None

State: Hover
├─ Background: #F3F4F6 (Gray 100)
└─ Cursor: pointer

State: Active
├─ Background: #E5E7EB (Gray 200)
└─ Text: #1F2937 (Gray 800)

State: Disabled
├─ Border: 1px solid #E5E7EB
├─ Text: #9CA3AF (Gray 400)
├─ Opacity: 60%
└─ Cursor: not-allowed
```

#### Danger Button

```
State: Default
├─ Background: #DC2626 (Red 600)
├─ Text: White (#FFFFFF)
├─ Similar structure to Primary Button
└─ Use for: Delete, Reject, Deactivate

State: Hover
├─ Background: #B91C1C (Red 700)
```

#### Button with Icon

```
Structure:
├─ Icon: 18px × 18px (left of text)
├─ Gap between icon & text: 8px
├─ Padding: 10px 16px (includes icon space)
└─ Text: 14px semibold

Example: "Create Task" button with + icon
```

#### Button Group

```
Layout:
├─ Horizontal: Gap 12px (desktop), 8px (mobile)
├─ Vertical: Gap 12px (all sizes, when stacked)
├─ Alignment: Right-aligned or center (form-dependent)

Mobile (< 768px):
└─ Stack vertically if > 2 buttons
└─ Each button: 100% width
```

### Form Elements

#### Input Field

```
State: Default
├─ Height: 40px
├─ Padding: 10px 12px
├─ Border: 1px solid #D1D5DB (Gray 300)
├─ Border radius: 6px
├─ Background: #FFFFFF
├─ Font: 14px, gray 700
└─ Placeholder: 14px, gray 400

State: Hover
├─ Border: 1px solid #9CA3AF (Gray 400)
└─ Background: #FFFFFF

State: Focus
├─ Border: 2px solid #2563EB (Blue 600)
├─ Outline: None
├─ Box shadow: 0 0 0 3px rgba(37, 99, 235, 0.1)
└─ Background: #FFFFFF

State: Filled
├─ Border: 1px solid #D1D5DB
├─ Background: #FFFFFF
└─ Text: Gray 900

State: Error
├─ Border: 2px solid #DC2626 (Red 600)
├─ Background: #FEF2F2 (Red 50)
└─ Icon: Red error icon (right side)

State: Disabled
├─ Border: 1px solid #E5E7EB
├─ Background: #F9FAFB (Gray 50)
├─ Text: #9CA3AF (Gray 400)
├─ Opacity: 60%
└─ Cursor: not-allowed

Label:
├─ Font: 14px semibold, gray 900
├─ Margin bottom: 8px
└─ Required indicator: Red asterisk (*) after label text

Helper Text:
├─ Font: 12px, gray 500
├─ Margin top: 6px
└─ Color for errors: Red 600

Sizes:
├─ Compact: 36px height, 8px 10px padding
├─ Default: 40px height, 10px 12px padding
└─ Large: 48px height, 12px 16px padding
```

#### Text Area

```
Similar to Input Field but:
├─ Min height: 120px
├─ Max height: 300px (or no limit)
├─ Padding: 12px
├─ Allows vertical resize
├─ Line height: 20px (1.43)
└─ Word wrap: enabled
```

#### Select Dropdown

```
State: Default (Closed)
├─ Height: 40px
├─ Appearance: Same as input field
├─ Right icon: Chevron down
├─ Padding: 10px 12px (with icon space reserved)
└─ Trigger: Click anywhere on element

State: Open
├─ Border: 2px solid #2563EB (Blue 600)
├─ Chevron icon: Rotated 180°
├─ Dropdown: Appears below input
├─ Max height: 300px
├─ Scroll: Enabled if > 5 items
└─ Z-index: 100+

Dropdown Items:
├─ Height: 40px
├─ Padding: 10px 12px
├─ Font: 14px, gray 700
├─ Background: White
├─ Hover: #F3F4F6 (Gray 100)
├─ Selected: #EFF6FF (Blue 50) + Blue 600 checkmark
└─ Disabled item: Gray 400, 60% opacity

Option:
├─ Selected indicator: Checkmark (left or right)
└─ Multi-select: Checkbox instead of checkmark
```

#### Checkbox

```
Default State:
├─ Size: 20px × 20px
├─ Border: 2px solid #D1D5DB (Gray 300)
├─ Border radius: 4px
├─ Background: White
└─ Cursor: pointer

Checked State:
├─ Background: #2563EB (Blue 600)
├─ Border: 2px solid #2563EB
├─ Checkmark: White, inside
└─ Cursor: pointer

Hover State:
├─ Border: 2px solid #9CA3AF (Gray 400)
└─ Background: Unchanged if checked

Disabled State:
├─ Background: #F9FAFB (Gray 50)
├─ Border: 2px solid #E5E7EB (Gray 200)
├─ Opacity: 60%
└─ Cursor: not-allowed

Label:
├─ Font: 14px, gray 700
├─ Margin left: 8px
└─ Clickable (clicks checkbox too)
```

#### Radio Button

```
Similar to checkbox but:
├─ Shape: Circle
├─ Size: 20px × 20px
├─ Border radius: 50%
├─ Selected indicator: Filled circle (12px) inside
└─ Single selection per group
```

#### Toggle Switch

```
Default (Off) State:
├─ Width: 44px
├─ Height: 24px
├─ Background: #E5E7EB (Gray 200)
├─ Border radius: 12px
├─ Circle: 20px white, left position
├─ Cursor: pointer
└─ Transition: 200ms ease

On State:
├─ Background: #2563EB (Blue 600)
├─ Circle: 20px white, right position
├─ Transition: 200ms ease
└─ Cursor: pointer

Disabled State:
├─ Background: #E5E7EB (Gray 200)
├─ Opacity: 60%
└─ Cursor: not-allowed

Label:
├─ Font: 14px, gray 700
├─ Margin right: 12px
└─ Clickable
```

#### Date Picker

```
Input Appearance:
├─ Same as text input
├─ Right icon: Calendar icon
└─ Click opens calendar overlay

Calendar Overlay:
├─ Width: 320px (mobile: 100% - margins)
├─ Month/Year header: Centered
├─ Navigation: Left/right arrows
├─ Day grid: 7 columns
├─ Background: White
├─ Border radius: 8px
├─ Box shadow: 0 4px 12px rgba(0,0,0,0.15)
└─ Z-index: 200+

Day Cell:
├─ Size: 40px × 40px
├─ Font: 14px
├─ Center aligned
├─ Hover: #F3F4F6 background
├─ Selected: #2563EB background, white text
├─ Today: Gray 400 underline
├─ Other month: Gray 300 text
└─ Disabled: Gray 200 background, 60% opacity

Range Selection:
├─ Start date: Blue background
├─ End date: Blue background
├─ Range between: Light blue background (#EFF6FF)
└─ Hover: Highlight range preview
```

### Cards

#### Standard Card

```
Layout:
├─ Border: 1px solid #E5E7EB (Gray 200)
├─ Border radius: 8px
├─ Background: White (#FFFFFF)
├─ Padding: 24px
├─ Box shadow: 0 1px 2px 0 rgba(0,0,0,0.05)
└─ Margin bottom: 16px

Hover State:
├─ Box shadow: 0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -1px rgba(0,0,0,0.06)
└─ Transition: 200ms ease

Card Header:
├─ Font: 18px semibold, gray 900
├─ Margin bottom: 12px
└─ Optional icon: 20px, left of title

Card Body:
├─ Font: 14px, gray 700
└─ Line height: 20px

Card Footer:
├─ Border top: 1px solid #E5E7EB
├─ Padding top: 16px
├─ Margin top: 16px
└─ Align: Right (actions)
```

#### List Card / Row Item

```
Layout:
├─ Padding: 16px 20px
├─ Border bottom: 1px solid #E5E7EB (Gray 200)
└─ Last item: No border

Hover State:
├─ Background: #F9FAFB (Gray 50)
└─ Cursor: pointer

Content Grid:
├─ Avatar (if needed): 40px, left
├─ Primary text: 14px semibold, gray 900
├─ Secondary text: 12px, gray 500 (below primary)
├─ Right content: Right-aligned, actions/metadata
└─ Gap: 12px between avatar and text

Actions (Right side):
├─ Icons: 18px, gray 500
├─ Hover: Gray 900
├─ Gap between icons: 8px
└─ Menu icon: Triggers action menu
```

#### Status Badge Card

```
Use for: Status indicators, small content boxes

Layout:
├─ Padding: 12px 16px
├─ Border radius: 6px
├─ Font: 13px semibold
├─ Icon: 16px, left of text
├─ Gap: 8px between icon and text
└─ Background: Color based on status (see status colors)

Status Examples:
├─ Success: Green 50 background, green 700 text
├─ Warning: Orange 50 background, orange 700 text
├─ Error: Red 50 background, red 700 text
└─ Info: Blue 50 background, blue 700 text
```

### Modals & Dialogs

#### Modal Overlay

```
Behavior:
├─ Background: rgba(0, 0, 0, 0.5) (50% black)
├─ Click outside: Closes modal (if dismissible)
├─ Keyboard: Escape key closes (if dismissible)
└─ Z-index: 300+

Entrance: Fade in (200ms ease-out)
Exit: Fade out (200ms ease-in)
```

#### Modal Dialog

```
Layout:
├─ Width: 600px (desktop) / 95% (tablet) / 100% - 32px margin (mobile)
├─ Max width: 90vw
├─ Max height: 90vh
├─ Background: White (#FFFFFF)
├─ Border radius: 12px
├─ Box shadow: 0 20px 25px -5px rgba(0,0,0,0.1)
├─ Padding: 32px
└─ Z-index: 310

Header:
├─ Font: 22px bold, gray 900
├─ Margin bottom: 8px
├─ Optional subtitle: 14px, gray 600
└─ Close button: 18px × icon, top-right (if dismissible)

Body:
├─ Margin: 16px 0
├─ Font: 14px, gray 700
└─ Max height: Scrollable if > 400px content

Footer:
├─ Border top: 1px solid #E5E7EB
├─ Padding top: 24px
├─ Margin top: 24px
├─ Display: Flex, justify-content: flex-end
├─ Gap: 12px between buttons
└─ Button order: [Cancel] [Action] (right-aligned)

Animations:
├─ Scale: Start 0.95, end 1 (200ms ease-out)
└─ Opacity: 0 to 1 (200ms ease-out)
```

### Toast Notifications

```
Position: Bottom-right (desktop) / Bottom-center (mobile)
Margin from edge: 24px (desktop) / 16px (mobile)
Max width: 400px
Z-index: 400+

Layout:
├─ Icon: 20px, left
├─ Message: 14px, white/dark text
├─ Close button: 16px ×, right
├─ Padding: 16px
├─ Border radius: 8px
├─ Box shadow: 0 10px 15px -3px rgba(0,0,0,0.1)
└─ Gap between elements: 12px

Types:

Success Toast:
├─ Background: #10B981 (Green 600)
├─ Icon: Checkmark
├─ Text: White
└─ Duration: 4000ms (or manual dismiss)

Error Toast:
├─ Background: #EF4444 (Red 500)
├─ Icon: X or alert
├─ Text: White
└─ Duration: 6000ms (or manual dismiss)

Warning Toast:
├─ Background: #F59E0B (Amber 500)
├─ Icon: Alert triangle
├─ Text: White
└─ Duration: 5000ms

Info Toast:
├─ Background: #3B82F6 (Blue 500)
├─ Icon: Info circle
├─ Text: White
└─ Duration: 4000ms

Animation:
├─ Enter: Slide in from right (200ms ease-out)
└─ Exit: Slide out to right (200ms ease-in)
```

### Tables

#### Table Header

```
Row Style:
├─ Background: #F3F4F6 (Gray 100)
├─ Border bottom: 2px solid #E5E7EB (Gray 200)
├─ Height: 48px

Column Header:
├─ Font: 12px semibold, gray 700
├─ Padding: 12px 16px
├─ Text align: Left (default) or right (numbers)
├─ Sortable columns: Add ↑↓ icon (right of text)
├─ Gap: 8px between text and sort icon
└─ Cursor: pointer (if sortable)

Sort Icon:
├─ Size: 14px
├─ Color: Gray 400 (default), Gray 700 (active)
└─ Rotation: ↑ (ascending), ↓ (descending)
```

#### Table Row

```
Row Style:
├─ Height: 48px
├─ Border bottom: 1px solid #E5E7EB (Gray 200)
├─ Background: White
└─ Last row: No border

Cell:
├─ Font: 14px, gray 700
├─ Padding: 12px 16px
└─ Vertical align: Middle

Hover State:
├─ Background: #F9FAFB (Gray 50)
├─ Cursor: pointer (if clickable)
└─ Transition: 150ms ease

Striped Rows (Optional):
├─ Even rows: #F9FAFB (Gray 50)
└─ Odd rows: White

Selected Row:
├─ Background: #EFF6FF (Blue 50)
├─ Checkbox: Checked
└─ Slight left border: 4px blue
```

#### Table with Actions

```
Actions Column (Right side):
├─ Width: Auto, fit buttons
├─ Padding: 12px 8px
├─ Content: Icon buttons or dropdown menu
├─ Gap between icons: 8px
└─ Always visible or revealed on hover

Action Icons:
├─ Size: 18px
├─ Color: Gray 500
├─ Hover: Gray 900
├─ Cursor: pointer
└─ Tooltip on hover

Dropdown Menu (More actions):
├─ Icon: Three dots (⋮)
├─ Click: Opens action menu
├─ Items: List of actions
├─ Background: White
├─ Border: 1px solid #D1D5DB
└─ Border radius: 6px

Pagination (If needed):
├─ Location: Bottom center or right
├─ Layout: [← Prev] [1] [2] [3] [Next →]
├─ Font: 14px, gray 700
├─ Padding: 24px
└─ Border top: 1px solid #E5E7EB
```

### Navigation Components

#### Top Navigation Bar

```
Layout:
├─ Height: 64px
├─ Background: White
├─ Border bottom: 1px solid #E5E7EB
├─ Padding: 0 24px (desktop) / 0 16px (mobile)
├─ Display: Flex, space-between
└─ Z-index: 50

Left Section (Logo/Brand):
├─ Logo: 32px height
├─ Brand text: 18px bold, gray 900
└─ Margin right: Auto (pushes right section)

Right Section (User/Actions):
├─ Display: Flex
├─ Gap: 16px
├─ Items: Search, notifications, profile menu
└─ Align: Center

User Profile Area:
├─ Avatar: 40px circle
├─ Name: 14px, gray 900 (desktop only)
├─ Dropdown: Arrow icon
└─ Click: Opens profile menu

Mobile (< 768px):
├─ Hide: Navigation items (use mobile menu)
├─ Show: Logo (centered), hamburger menu (right)
└─ Height: 56px
```

#### Sidebar Navigation

```
Layout:
├─ Width: 280px (desktop) / 100% (mobile, drawer)
├─ Background: White (#FFFFFF)
├─ Border right: 1px solid #E5E7EB
├─ Padding: 0
├─ Height: 100vh (full height, scrollable)
└─ Z-index: 40 (mobile: 90, overlay)

Header Section:
├─ Padding: 24px 16px
├─ Content: Logo or workspace name
├─ Border bottom: 1px solid #E5E7EB
└─ Font: 16px bold, gray 900

Navigation Group:
├─ Title: 12px semibold, gray 500 (optional)
├─ Padding: 16px 8px (around title)
└─ Margin bottom: 8px

Navigation Item:
├─ Font: 14px, gray 700
├─ Padding: 10px 16px
├─ Border radius: 6px
├─ Margin: 0 8px
├─ Height: 40px (icon + text) / 36px (text only)
├─ Display: Flex, align-items: center
├─ Icon: 20px, left (margin-right: 12px)
└─ Gap: 12px between icon and text

Navigation Item States:

Default:
├─ Background: Transparent
├─ Text: Gray 700
├─ Icon: Gray 500
└─ Cursor: pointer

Hover:
├─ Background: #F3F4F6 (Gray 100)
├─ Text: Gray 900
└─ Icon: Gray 700

Active:
├─ Background: #EFF6FF (Blue 50)
├─ Text: Blue 600
├─ Icon: Blue 600
├─ Left border: 3px solid Blue 600
└─ Padding left: 13px (account for border)

Disabled:
├─ Text: Gray 400
├─ Icon: Gray 300
├─ Opacity: 60%
└─ Cursor: not-allowed

Submenu:
├─ Padding left: 32px (nested under parent)
├─ Font: 13px
└─ Only visible if parent active or expanded

Mobile (< 768px):
├─ Position: Fixed, left: -280px (closed)
├─ Left: 0 (open)
├─ Width: 280px or 90vw
├─ Height: 100vh
├─ Overlay: Transparent background behind
├─ Z-index: 90
└─ Transition: 300ms ease-out
```

### Badges & Tags

#### Badge (Status)

```
Layout:
├─ Padding: 4px 8px
├─ Border radius: 4px
├─ Font: 11px semibold
├─ White space: nowrap
└─ Display: inline-block

Variants:
├─ Success: Green 50 background, green 700 text
├─ Warning: Amber 50 background, amber 700 text
├─ Error: Red 50 background, red 700 text
├─ Info: Blue 50 background, blue 700 text
└─ Default: Gray 50 background, gray 700 text

With Icon:
├─ Icon: 12px, left
├─ Gap: 4px between icon and text
└─ Padding: 4px 6px 4px 4px (adjust for icon)
```

#### Tag (Removable)

```
Similar to Badge:
├─ Padding: 6px 8px
├─ Close button: × (right side)
├─ Close button size: 14px
├─ Gap: 6px between text and close
└─ Click close: Remove tag
```

### Dividers

```
Horizontal Divider:
├─ Height: 1px
├─ Background: #E5E7EB (Gray 200)
├─ Margin: 24px 0
└─ Full width

With Label:
├─ Display: Flex, align-items: center
├─ Left divider: 25% width
├─ Text: 12px, gray 500
├─ Right divider: 25% width
└─ Gaps: 12px on each side of text

Vertical Divider:
├─ Width: 1px
├─ Height: 100% (or fixed height)
├─ Background: #E5E7EB
└─ Margin: 0 12px
```

---

## Page Templates

### Dashboard Template

```
┌──────────────────────────────────────────────────────────────┐
│ HEADER (Top Navigation)                                      │
│ Logo | Workspace Name | ← Search | 🔔 | 👤 Menu            │
├──────────────────────────────────────────────────────────────┤
│ ┌─────────────────────┬──────────────────────────────────┐  │
│ │                     │                                  │  │
│ │ SIDEBAR MENU        │ DASHBOARD CONTENT               │  │
│ │                     │ ┌────────────────────────────┐   │  │
│ │ Dashboard           │ │ H1: Dashboard Title        │   │  │
│ │ Employees           │ │ Breadcrumbs                │   │  │
│ │ Attendance          │ │ [Quick Actions Buttons]    │   │  │
│ │ Leave Requests      │ │                            │   │  │
│ │ Calendar            │ ├────────────────────────────┤   │  │
│ │ Taskboard           │ │ STATUS CARDS (1-4 per row)│   │  │
│ │ Announcements       │ │ - Counter                  │   │  │
│ │ Complaints          │ │ - Label                    │   │  │
│ │ Performance Index   │ │ - Trend arrow              │   │  │
│ │ EOD Summary         │ │                            │   │  │
│ │ Notifications       │ ├────────────────────────────┤   │  │
│ │ Settings            │ │ CHART SECTION              │   │  │
│ │ My Profile          │ │ - Title: 18px bold         │   │  │
│ │ ─────────────       │ │ - Recharts component       │   │  │
│ │ Workspace Selector  │ │                            │   │  │
│ │ (if multi-tenant)   │ ├────────────────────────────┤   │  │
│ │                     │ │ RECENT ITEMS (Card list)   │   │  │
│ │                     │ │ - Date, Title, Status      │   │  │
│ │                     │ │                            │   │  │
│ └─────────────────────┴──────────────────────────────┘   │  │
│                                                            │  │
└──────────────────────────────────────────────────────────────┘
```

### List Template

```
┌──────────────────────────────────────────────────────────────┐
│ HEADER: List Title | Breadcrumbs                            │
├──────────────────────────────────────────────────────────────┤
│                                                              │
│ [+ NEW] [FILTERS ▼] [SEARCH] [EXPORT ▼] [SORT ▼]            │
│                                                              │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ NAME          | DEPT      | STATUS    | ACTIONS          │ │
│ ├──────────────────────────────────────────────────────────┤ │
│ │ John Doe      | Marketing | Active    | [⋯ More]        │ │
│ │ Jane Smith    | Sales     | Pending   | [⋯ More]        │ │
│ │ Bob Johnson   | IT        | Active    | [⋯ More]        │ │
│ │                                                          │ │
│ ├──────────────────────────────────────────────────────────┤ │
│ │ Showing 1-10 of 45 items | [← Prev] [1] [2] [Next →]   │ │
│ └──────────────────────────────────────────────────────────┘ │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

### Detail Template

```
┌──────────────────────────────────────────────────────────────┐
│ HEADER: Item Title [Status Badge] | [Edit] [More ▼]         │
├──────────────────────────────────────────────────────────────┤
│ ┌──────────────────────┬─────────────────────────────────┐  │
│ │                      │                                 │  │
│ │ CONTENT (LEFT)       │ SIDEBAR (RIGHT)                │  │
│ │                      │ ┌───────────────────────────┐   │  │
│ │ [TABS]               │ │ RELATED INFO              │   │  │
│ │ Overview             │ │ - Status badge            │   │  │
│ │ History              │ │ - Dates/timeline          │   │  │
│ │ Related Items        │ │ - Owner/Creator           │   │  │
│ │                      │ │ - Actions                 │   │  │
│ │ ┌──────────────────┐ │ ├───────────────────────────┤   │  │
│ │ │ TAB CONTENT      │ │ │ ADDITIONAL INFO           │   │  │
│ │ │ ┌──────────────┐ │ │ │ - Metadata                │   │  │
│ │ │ │ Field | Value│ │ │ │ - Audit log              │   │  │
│ │ │ │ Field | Value│ │ │ │                           │   │  │
│ │ │ │ Field | Value│ │ │ │                           │   │  │
│ │ │ └──────────────┘ │ │ └───────────────────────────┘   │  │
│ │ │                  │ │                                 │  │
│ │ └──────────────────┘ │                                 │  │
│ │                      │                                 │  │
│ └──────────────────────┴─────────────────────────────────┘  │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

### Form Template

```
┌──────────────────────────────────────────────────────────────┐
│ HEADER: Form Title | Help text or description               │
├──────────────────────────────────────────────────────────────┤
│                                                              │
│ MAX WIDTH: 600px (centered or left-aligned)                 │
│                                                              │
│ ┌────────────────────────────────────────────────────────┐  │
│                                                            │  │
│ SECTION 1 (Optional)                                       │  │
│ ┌────────────────────────────────────────────────────────┐  │
│                                                            │  │
│  LABEL 1 *                                                 │  │
│  [Input field........................]                     │  │
│  Helper text or error message                              │  │
│                                                            │  │
│  LABEL 2                                                   │  │
│  [Dropdown▼..........................]                     │  │
│                                                            │  │
│  LABEL 3                                                   │  │
│  [☑] Checkbox text                                         │  │
│                                                            │  │
│ ─────────────────────────────────────                      │  │
│                                                            │  │
│ SECTION 2 (Optional)                                       │  │
│ ┌────────────────────────────────────────────────────────┐  │
│                                                            │  │
│  LABEL 4                                                   │  │
│  [Text area.....................................]         │  │
│  [........................................]              │  │
│  [........................................]              │  │
│                                                            │  │
│ ─────────────────────────────────────                      │  │
│                                                            │  │
│ [Cancel Button] [Submit Button]                            │  │
│ (Right-aligned)                                            │  │
│                                                            │  │
└────────────────────────────────────────────────────────────┘  │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

---

## Navigation Design

### Main Navigation Hierarchy

```
Employee View:
├─ 📊 Dashboard
├─ 👥 Employees (limited view)
├─ 📋 Attendance
├─ 🗓️  Leave Requests
├─ 📅 Calendar
├─ ✅ Taskboard
├─ 📢 Announcements
├─ 💬 Complaints
├─ 🔔 Notifications
├─ ⚙️  Settings (limited)
└─ 👤 My Profile

Manager View (Adds):
├─ 📊 Attendance Tracker
├─ 📈 Performance Index
├─ 📄 EOD Summary
├─ Inbox (Manager decision queue)
└─ ⚙️  Settings (full access)

Owner View (Full Access):
├─ 👥 Employees (full management)
├─ 💰 Billing/Payments (if applicable)
├─ 🔐 Security
└─ ⚙️  Settings (all sections)
```

### Breadcrumb Navigation

```
Format: [Icon] Home > Section > Page

Example 1: Home > Employees > John Doe
Example 2: Home > Dashboard > Attendance > History
Example 3: Home > Leave Requests > Pending

Styling:
├─ Font: 12px, gray 600
├─ Separator: " > " (gray 400)
├─ Home icon: 14px, blue
├─ Current page: Gray 900 (bold)
├─ Clickable items: Blue 600 (underline on hover)
└─ Max items: 4 (if more, use [...] for earlier items)
```

---

## Icons & Imagery

### Icon System

**Icon Library:** lucide-react (all icons 18-24px sizes)

| Icon               | Usage                   |
| ------------------ | ----------------------- |
| 🏠 `Home`          | Dashboard, home         |
| 👥 `Users`         | Employees, members      |
| 📋 `Calendar`      | Calendar, schedule      |
| 🕐 `Clock`         | Attendance, time        |
| 📝 `CheckSquare`   | Tasks, form             |
| ✅ `Check`         | Approved, complete      |
| ❌ `X`             | Reject, close, error    |
| ⚠️ `AlertTriangle` | Warning, alert          |
| ℹ️ `Info`          | Information             |
| ⚙️ `Settings`      | Settings, configuration |
| 🔔 `Bell`          | Notifications           |
| 🔍 `Search`        | Search                  |
| 📊 `BarChart3`     | Analytics, reports      |
| 📈 `TrendingUp`    | Growth, positive        |
| 📉 `TrendingDown`  | Decline, negative       |
| 👤 `User`          | Profile, account        |
| 🔑 `Lock`          | Security, private       |
| 🔓 `Unlock`        | Unlock                  |
| ⬆️ `ArrowUp`       | Sort ascending          |
| ⬇️ `ArrowDown`     | Sort descending         |
| ⋮ `MoreVertical`   | Menu, more actions      |
| ⊕ `Plus`           | Add, create new         |
| 🗑️ `Trash2`        | Delete                  |
| ✏️ `Edit`          | Edit, modify            |
| 👁️ `Eye`           | View, visible           |
| 👁️❌ `EyeOff`      | Hidden                  |
| 📥 `Download`      | Download, export        |
| 📤 `Upload`        | Upload, import          |
| ↗️ `ExternalLink`  | External link           |
| ✉️ `Mail`          | Email, message          |

### Avatar System

```
User Avatar:
├─ Size options: 24px, 32px, 40px, 48px, 56px, 64px
├─ Shape: Circle (border-radius: 50%)
├─ Background: User color or initials
├─ Image: Profile photo (if available)
├─ Fallback: Initials (2-3 letters, centered, white text)
└─ Border: 2px solid white (when on colored background)

Avatar Background Colors (rotate through):
├─ Color 1: #3B82F6 (Blue)
├─ Color 2: #8B5CF6 (Purple)
├─ Color 3: #EC4899 (Pink)
├─ Color 4: #F59E0B (Amber)
├─ Color 5: #10B981 (Green)
├─ Color 6: #06B6D4 (Cyan)
└─ (Assign based on user ID hash)

Text in Avatar:
├─ Font weight: Bold (600)
├─ Font size: 50% of avatar size
├─ Color: White
└─ Line height: 1
```

### Illustration Style

**Recommended:** Simple, minimalist illustrations for:

- Empty states
- Error screens
- Success confirmations
- Onboarding

**Characteristics:**

- Flat design (no gradients/shadows)
- 2-3 colors max
- 200-300px typical size
- SVG format (scalable)

---

## Mobile & Responsive Design

### Breakpoints & Grid

```
Mobile (< 640px):
├─ Grid columns: 4
├─ Margin: 16px (left & right)
├─ Gutter: 12px
├─ Max container: none (full width - margins)
└─ Navigation: Bottom tab bar OR hamburger + drawer

Tablet (640px - 1024px):
├─ Grid columns: 8
├─ Margin: 24px (left & right)
├─ Gutter: 16px
├─ Max container: 672px
└─ Navigation: Top + sidebar (if space)

Desktop (> 1024px):
├─ Grid columns: 12
├─ Margin: 48px (left & right)
├─ Gutter: 24px
├─ Max container: 1280px
└─ Navigation: Full sidebar + top bar
```

### Mobile-Specific Patterns

#### Bottom Tab Navigation (Mobile Alternative)

```
Position: Fixed bottom, full width
Height: 60px
Style:
├─ Background: White
├─ Border top: 1px solid #E5E7EB
├─ Safe area: Padding bottom (iPhone notch)
├─ 5 tabs max
└─ Z-index: 40

Tab Item:
├─ Icon: 24px
├─ Label: 10px (optional)
├─ Padding: 8px
├─ Center aligned
├─ Active: Blue 600 icon + text
└─ Inactive: Gray 400 icon

Main items (tab navigation):
├─ Dashboard
├─ Attendance
├─ Leave
├─ Taskboard
└─ Menu (opens drawer with rest)
```

#### Hamburger Menu & Drawer

```
Hamburger Button:
├─ Icon: 24px (three horizontal lines)
├─ Color: Gray 700
├─ Position: Top-left (below logo)
└─ Padding: 12px

Drawer/Sidebar (Mobile):
├─ Position: Fixed left
├─ Width: 280px or 90vw (smaller)
├─ Height: 100vh
├─ Background: White
├─ Z-index: 90
├─ Overlay: rgba(0,0,0,0.5) (semi-transparent)
├─ Animation: Slide in from left (300ms)
└─ Close: X icon (top-right) or click overlay

Content:
├─ Header: Logo/brand name
├─ Menu items: Full navigation list
├─ Footer: User profile
└─ Scrollable if overflow

Closed Position: left: -280px
Open Position: left: 0
Overlay: Click to close
Swipe: Left to close (if supported)
```

### Touch-Friendly Design

```
Button Size:
├─ Minimum touch target: 44px × 44px
├─ Padding: 12px 16px (minimum 44px height)
└─ Preferred: 48px height

Spacing:
├─ Touch margins: 8-12px between interactive elements
├─ Avoid: Overlapping or closely-spaced clickable items
└─ Larger hit areas for common actions

Mobile Form:
├─ Input height: 44px (for easy typing)
├─ Padding: 12px 12px (extra space)
├─ Label: Tap-to-focus (label clickable)
├─ Keyboard: Auto-open (email, number inputs)
└─ Error messages: Below input, ≥14px text

Scrollable Content:
├─ Momentum scrolling: enabled
├─ Scroll hints: Subtle shadows at edges
└─ Pull-to-refresh: Optional (if beneficial)
```

---

## Dark Mode (Optional)

### Color Overrides for Dark Theme

```
Primary BG: #111827 (Gray 900)
Secondary BG: #1F2937 (Gray 800)
Card BG: #1F2937 (Gray 800)
Border: #374151 (Gray 700)

Text Primary: #F9FAFB (Gray 50)
Text Secondary: #D1D5DB (Gray 300)
Text Tertiary: #9CA3AF (Gray 400)

Accent Colors: Same (Blue, Green, Red, etc.)

Hover State:
├─ Light mode: Gray 100
└─ Dark mode: Gray 800

Link:
├─ Light mode: Blue 600
└─ Dark mode: Blue 400

Status Colors (adjusted):
├─ Success: Green 500 (lighter than light mode)
├─ Warning: Amber 400
├─ Error: Red 500
└─ Info: Blue 400
```

### Dark Mode Toggle

```
Location: Top-right (user menu area) OR settings
Icon: Sun/Moon toggle
Behavior:
├─ Click: Toggle dark/light
├─ Save: To localStorage
├─ Load: Check localStorage on page load
└─ System preference: Optional (prefers-color-scheme)
```

---

## Animation Guidelines

### Transition Guidelines

```
General Animation:
├─ Default duration: 200ms
├─ Easing: ease-out (faster start, slower end)
└─ Properties: opacity, transform, color

Animation Types:

Entrance (into view):
├─ Fade: opacity 0 → 1 (150-200ms)
├─ Slide in: transform translateY/X (200-300ms)
└─ Scale: transform scale (200ms)

Exit (leaving view):
├─ Fade out: opacity 1 → 0 (150ms)
├─ Slide out: transform translateY/X (150-200ms)
└─ Scale: transform scale (150ms)

Hover Effects:
├─ Button hover: background change (150ms) + shadow (150ms)
├─ Link hover: color change (150ms) + underline (150ms)
└─ Icon hover: color change (150ms) + scale 1.1 (150ms)

Interactions:
├─ Button press: scale 0.98 (100ms) + color change
├─ Input focus: border color + shadow (200ms)
├─ Modal open: opacity 0→1 + scale 0.95→1 (200ms)
└─ Loading spinner: rotate 360° (1000ms, loop)
```

### CSS Transition Examples

```css
/* Button Hover */
button {
  transition:
    background-color 150ms ease-out,
    box-shadow 150ms ease-out,
    transform 100ms ease-out;
}

button:hover {
  background-color: /* darker color */;
  box-shadow: /* larger shadow */;
}

button:active {
  transform: scale(0.98);
}

/* Modal Entry */
.modal {
  animation: slideUp 200ms ease-out;
  opacity: 0;
  animation-fill-mode: forwards;
}

@keyframes slideUp {
  from {
    opacity: 0;
    transform: translateY(20px) scale(0.95);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

/* Loading Spinner */
.spinner {
  animation: spin 1000ms linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
```

### Avoid (Performance)

- Box-shadow animations (use opacity instead)
- Width/height animations (use scale)
- Multiple simultaneous animations (max 2-3)
- Animations on scroll (use intersection observer)

---

## Accessibility Standards

### WCAG 2.1 Level AA (Minimum)

#### Color Contrast

```
Normal text (< 18px):
├─ Ratio: 4.5:1 (minimum)
└─ Example: #111827 text on #FFFFFF (21:1)

Large text (≥ 18px bold or ≥ 24px regular):
├─ Ratio: 3:1 (minimum)
└─ Example: #2563EB on #FFFFFF (8.6:1)

UI components (borders, icons):
├─ Ratio: 3:1 (minimum)
└─ Example: Button border #2563EB (8.6:1)

Test tool: WebAIM Contrast Checker
```

#### Keyboard Navigation

```
Focusable Elements:
├─ Buttons, links, inputs, selects
├─ Tab order: Logical (left-to-right, top-to-bottom)
├─ Focus visible: Always shown (outline or highlight)
└─ Focus trap: Modal dialogs trap focus

Focus Indicator:
├─ Outline: 2px solid #2563EB
├─ Outline offset: 2px
├─ Sufficient contrast: 3:1 minimum
└─ Visible: No removal with CSS

Keyboard Shortcuts:
├─ Avoid: Single character shortcuts (can interfere with typing)
├─ Alt + key combinations: Available for main actions
└─ Document: Keyboard shortcuts in help/settings
```

#### ARIA Labels & Roles

```
Buttons:
├─ Icon buttons: <button aria-label="Create new task">
└─ Text buttons: Visible text (no extra label needed)

Links:
├─ Same destination: Same accessible name
├─ "Read more" links: aria-label="Read more about [topic]"
└─ Avoid: "Click here" (use descriptive text)

Form Inputs:
├─ <label for="email">Email</label>
├─ <input id="email" aria-describedby="email-help">
├─ <small id="email-help">We'll never share your email</small>
└─ Required fields: aria-required="true" OR *

Icons:
├─ Decorative: aria-hidden="true"
├─ Meaningful: aria-label="Delete record"
└─ Status badge: aria-label="Status: Approved"

Live Regions:
├─ Success message: aria-live="polite"
├─ Error alert: aria-live="assertive"
└─ Loading: aria-busy="true"

Landmarks:
├─ <header>: Site header
├─ <nav>: Navigation
├─ <main>: Main content
├─ <aside>: Sidebar
└─ <footer>: Site footer
```

#### Text Alternatives

```
Images:
├─ Informative: Descriptive alt text (20-30 words max)
├─ Decorative: alt="" (empty string)
├─ Chart/graph: Describe data, not visual appearance
└─ Example: alt="Bar chart showing attendance rates by month"

Icons:
├─ Part of text: aria-hidden="true"
├─ Standalone action: aria-label or title attribute
└─ Example: <button aria-label="Delete"><TrashIcon /></button>

Videos:
├─ Captions: For all speech
├─ Audio description: For visual content
└─ Transcript: Available link below video
```

#### Mobile Accessibility

```
Touch Targets:
├─ Minimum size: 44 × 44 pixels (iOS) / 48 × 48 dp (Android)
├─ Spacing: 8px minimum between targets
└─ Avoid: Hover-only actions

Orientation:
├─ Support both: Portrait & landscape
├─ Don't lock: Allow user to rotate
└─ Test: On actual devices

Text Size:
├─ Min: 14px (body text)
├─ Respect: User zoom (don't disable)
├─ Zoom: Minimum 200% should still work
└─ Meta viewport: maximum-scale=5.0

Readability:
├─ Line length: 50-80 characters
├─ Line spacing: 1.5x font size (minimum)
├─ Dark mode: Support for reduced glare
└─ Avoid: All caps (harder to read)
```

#### Testing Checklist

- [ ] Keyboard navigation: Tab through all pages
- [ ] Screen reader: Test with NVDA (Windows) or VoiceOver (Mac)
- [ ] Color contrast: Use WebAIM checker (all text 4.5:1)
- [ ] Focus visible: Outline or highlight on all focusable elements
- [ ] Form labels: All inputs have associated labels
- [ ] Error messages: Clearly identify field + suggest fix
- [ ] Images: All have alt text (decorative: empty)
- [ ] Links: Descriptive text (not "click here")
- [ ] Mobile: Test on 44px touch targets
- [ ] Resize: Works at 200% zoom without scrolling

---

## Export & Implementation Notes

### Figma Setup

1. **Create Design System**
   - Colors: Create color library with defined palette
   - Typography: Create text styles (H1-H4, Body, etc.)
   - Components: Build reusable component library
   - Variations: Create component variants (states)

2. **Component Structure**
   - Buttons: Primary, Secondary, Danger (3 variants each)
   - Forms: Inputs, Selects, Checkboxes, Radios, Toggles
   - Cards: Standard, List, Status
   - Navigation: Sidebar, Top bar, Mobile drawer
   - Modals: Dialog, Confirmation, Error

3. **Documentation**
   - Add design specs to component descriptions
   - Link to guidelines (this document)
   - Use annotations for design decisions
   - Include usage examples

4. **Handoff**
   - Export as design tokens (JSON)
   - Create developer handoff guide
   - Include Storybook links (if available)

### Google Design Kits

1. **Share Templates**
   - Create shared slide library
   - Page templates (Dashboard, List, Detail, Form)
   - Component library (all UI components)

2. **Color & Typography Guides**
   - Palettes: Import exact hex codes
   - Type scales: Document all sizes/weights
   - Usage rules: When to use each style

---

**Document Version:** 1.0  
**Last Updated:** May 2026  
**Ready for:** Figma, Adobe XD, Google Design Tools, Design System Implementation
