"""Independent bounds for the rendered content between reader controls."""

READER_GEOMETRY = """{
  window.readerBounds = target => {
    const nav = document.querySelector('.practice-page-tools')
    const box = nav.getBoundingClientRect()
    const below = getComputedStyle(nav).position === 'fixed'
    const top = below ? parseFloat(getComputedStyle(nav,'::before').height) || 0 : box.bottom
    let bottom = below ? box.top : innerHeight
    const player = document.querySelector('.full-song-player, .practice-dock')
    if(target && player) {
      const dock = player.getBoundingClientRect()
      const row = target.getBoundingClientRect()
      if(row.right > dock.left && row.left < dock.right) bottom = Math.min(bottom, dock.top)
    }
    return {top, bottom}
  }
  window.readerVisible = target => {
    const {top, bottom} = readerBounds(target)
    const box = target.getBoundingClientRect()
    const hit = document.elementFromPoint(box.x + box.width/2, box.y + box.height/2)
    return box.top >= top-1 && box.bottom <= bottom+1 && target.contains(hit)
  }
}"""
