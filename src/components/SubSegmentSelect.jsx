import CreatableCatalogSelect from './CreatableCatalogSelect.jsx'

export default function SubSegmentSelect({ category, value, onChange, style = {} }) {
  return (
    <CreatableCatalogSelect
      catalog="subSegmentsByCategory"
      category={category}
      value={value}
      onChange={onChange}
      placeholder="Select sub-segment..."
      addPlaceholder="Enter custom sub-segment..."
      style={style}
    />
  )
}
