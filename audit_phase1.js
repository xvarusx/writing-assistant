// PHASE 1: AUDIT - Scan every page and report issues
const pages = penpotUtils.getPages();
const audit = [];

for (const p of pages) {
  const page = penpotUtils.getPageByName(p.name);
  await penpot.openPage(page);
  
  // Find all boards
  const boards = page.root.children.filter(c => c.type === "board");
  
  for (const board of boards) {
    // Check if board has flex/grid layout
    const hasFlex = !!board.flexLayout;
    const hasGrid = !!board.gridLayout;
    
    if (board.children.length >= 2 && !hasFlex && !hasGrid) {
      audit.push({
        page: p.name,
        layerId: board.id,
        name: board.name,
        problem: "Board with 2+ children but NO layout (flex/grid)",
        plannedFix: "Add flex or grid layout based on child arrangement"
      });
    }
    
    // Check children for manual positioning patterns
    for (const child of board.children) {
      // Groups acting as containers
      if (child.type === "group" && child.children && child.children.length >= 2) {
        audit.push({
          page: p.name,
          layerId: child.id,
          name: child.name,
          problem: "Group acting as container (holds multiple children)",
          plannedFix: "Convert to board with flex layout"
        });
      }
      
      // Text with fixed width that should hug/fill
      if (child.type === "text" && child.growType === "fixed" && child.width > 100) {
        audit.push({
          page: p.name,
          layerId: child.id,
          name: child.name || child.characters?.slice(0,30),
          problem: "Text layer with fixed width where parent should hug/fill",
          plannedFix: "Change to auto-width or auto-height, let parent layout handle sizing"
        });
      }
      
      // Generic names
      const genericNames = ["Frame", "Group", "Rectangle", "Board", "Ellipse", "Text"];
      if (genericNames.some(gn => child.name === gn || child.name?.startsWith(gn + " "))) {
        audit.push({
          page: p.name,
          layerId: child.id,
          name: child.name,
          problem: "Generic layer name",
          plannedFix: "Rename to meaningful name (e.g., 'Button/Label', 'Card/Content')"
        });
      }
    }
    
    // Look for row/column patterns in children positions
    if (board.children.length >= 3) {
      const positions = board.children.map(c => ({x: c.x, y: c.y, w: c.width, h: c.height, name: c.name}));
      // Check for horizontal row (similar y, different x)
      const yGroups = {};
      for (const pos of positions) {
        const key = Math.round(pos.y / 4) * 4; // snap to 4px grid
        if (!yGroups[key]) yGroups[key] = [];
        yGroups[key].push(pos);
      }
      for (const [y, items] of Object.entries(yGroups)) {
        if (items.length >= 3) {
          audit.push({
            page: p.name,
            layerId: board.id,
            name: board.name,
            problem: `Board has ${items.length} children aligned horizontally at y≈${y} (likely needs flex row)`,
            plannedFix: "Add flex layout direction=row, align-items=center, gap=8/12/16"
          });
          break;
        }
      }
      
      // Check for vertical stack (similar x, different y)
      const xGroups = {};
      for (const pos of positions) {
        const key = Math.round(pos.x / 4) * 4;
        if (!xGroups[key]) xGroups[key] = [];
        xGroups[key].push(pos);
      }
      for (const [x, items] of Object.entries(xGroups)) {
        if (items.length >= 3) {
          audit.push({
            page: p.name,
            layerId: board.id,
            name: board.name,
            problem: `Board has ${items.length} children aligned vertically at x≈${x} (likely needs flex column)`,
            plannedFix: "Add flex layout direction=column, gap=8/12/16"
          });
          break;
        }
      }
    }
  }
  
  // Duplicate detection: find shapes with similar structure
  // This is harder without component info, but we can look for repeated patterns
}

return audit;
