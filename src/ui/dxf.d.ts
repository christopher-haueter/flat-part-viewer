// The build puts .dxf files into the page as text.
declare module "*.dxf" {
  const text: string;
  export default text;
}
