import Link from 'next/link';
export default function NotFound() {
  return (
    <div className="p-8 text-sm">
      <p>Хуудас олдсонгүй.</p>
      <Link className="mt-4 inline-block underline" href="/">
        Төлөвлөгөө рүү буцах
      </Link>
    </div>
  );
}
