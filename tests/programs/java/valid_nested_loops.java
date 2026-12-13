public class Main {
    public static void main(String[] args) {
        // A small multiplication table
        for (int row = 1; row <= 4; row++) {
            for (int col = 1; col <= 4; col++) {
                System.out.print(row * col + "\t");
            }
            System.out.println();
        }

        // A triangle of stars
        final int n = 4;
        int i = 1;
        while (i <= n) {
            int j = 0;
            do {
                System.out.print('*');
                j++;
            } while (j < i);
            System.out.println();
            i++;
        }
    }
}
